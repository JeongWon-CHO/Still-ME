import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { revokeAppleAuthorization } from './apple.js';

const appleConfig = {
  clientId: 'com.ahinarium.stillme',
  teamId: Deno.env.get('APPLE_TEAM_ID'),
  keyId: Deno.env.get('APPLE_KEY_ID'),
  privateKey: Deno.env.get('APPLE_PRIVATE_KEY'),
};

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }

  const token = request.headers
    .get('Authorization')
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return new Response(null, { status: 401 });

  const server = createClient(
    Deno.env.get('SUPABASE_URL'),
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const {
    data: { user },
    error: authError,
  } = await server.auth.getUser(token);
  if (authError?.code === 'user_not_found')
    return new Response(null, { status: 204 });
  if (authError || !user) return new Response(null, { status: 401 });

  // Revoke first: once the user is deleted, a retry can no longer reach this.
  // Clients before 1.1.0 send no code; they keep the manual unlink guidance.
  const apple = user.identities?.find(
    (identity) => identity.provider === 'apple',
  );
  if (apple && request.body) {
    const body = await request.json().catch(() => null);
    const code = body?.appleAuthorizationCode;
    if (typeof code !== 'string' || !code) {
      return new Response(null, { status: 400 });
    }
    const result = await revokeAppleAuthorization({
      code,
      subject: apple.identity_data?.sub ?? apple.id,
      config: appleConfig,
    });
    if (result === 'rejected') return new Response(null, { status: 403 });
    if (result !== 'revoked') return new Response(null, { status: 503 });
  }

  const account = { account_id: user.id };
  const started = await server.rpc('begin_account_deletion', account);
  if (started.error) return new Response(null, { status: 503 });
  if (!started.data) return new Response(null, { status: 204 });

  const storage = server.storage.from('journal-photos');
  // Bound the work per request; retrying continues where this batch left off.
  for (let batch = 0; batch < 10; batch++) {
    const { data: paths, error } = await server.rpc(
      'account_deletion_photo_paths',
      account,
    );
    if (error) return new Response(null, { status: 503 });

    if (paths.length === 0) {
      const { error: deletionError } = await server.auth.admin.deleteUser(
        user.id,
      );
      if (deletionError && deletionError.code !== 'user_not_found') {
        return new Response(null, { status: 503 });
      }
      return new Response(null, { status: 204 });
    }

    const { error: storageError } = await storage.remove(
      paths.map(({ path }) => path),
    );
    if (storageError) return new Response(null, { status: 503 });
  }

  return new Response(null, { status: 503 });
});

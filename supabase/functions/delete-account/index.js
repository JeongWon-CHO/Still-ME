import { createClient } from 'npm:@supabase/supabase-js@2.119.2';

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

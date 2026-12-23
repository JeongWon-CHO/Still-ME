const invalidBody = Symbol('invalid body');

// Clients before 1.1.0 POST without a body, and Deno exposes a non-null
// request.body even then, so decide from the text itself.
async function readBody(request) {
  const text = await request.text().catch(() => null);
  if (text === null) return invalidBody;
  if (!text.trim()) return undefined;
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body)
      ? body
      : invalidBody;
  } catch {
    return invalidBody;
  }
}

const empty = (status) => new Response(null, { status });

/**
 * server: Supabase client with the service role key.
 * revokeApple(code, subject): resolves revokeAppleAuthorization's result.
 */
export function createDeleteAccountHandler({
  server,
  revokeApple,
  log = console.error,
}) {
  async function revoke(code, subject) {
    const result = await revokeApple(code, subject);
    if (result.outcome !== 'revoked') {
      const { outcome, step, status, error } = result;
      log('apple_revoke_failed', { outcome, step, status, error });
    }
    return result.outcome;
  }

  return async (request) => {
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }

    const token = request.headers
      .get('Authorization')
      ?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return empty(401);

    const body = await readBody(request);
    if (body === invalidBody) return empty(400);
    const code = body?.appleAuthorizationCode;
    const validCode = typeof code === 'string' && code !== '';

    const {
      data: { user },
      error: authError,
    } = await server.auth.getUser(token);
    if (authError?.code === 'user_not_found') {
      // A retry after a lost response still re-confirmed with Apple, which
      // linked the app again. Revoke that link; it can only be the caller's.
      if (validCode) await revoke(code, null);
      return empty(204);
    }
    if (authError || !user) return empty(401);

    // Revoke first: once the user is deleted, a retry can no longer reach this.
    // Requests without a code (older or non-iOS clients) skip revocation and
    // the app shows the manual unlink guidance instead. Other accounts ignore
    // the field.
    const apple = user.identities?.find(
      (identity) => identity.provider === 'apple',
    );
    if (apple && code !== undefined) {
      if (!validCode) return empty(400);
      const outcome = await revoke(code, apple.identity_data?.sub ?? apple.id);
      if (outcome === 'mismatch') return empty(403);
      if (outcome === 'rejected') return empty(400);
      if (outcome !== 'revoked') return empty(503);
    }

    const account = { account_id: user.id };
    const started = await server.rpc('begin_account_deletion', account);
    if (started.error) return empty(503);
    if (!started.data) return empty(204);

    const storage = server.storage.from('journal-photos');
    // Bound the work per request; retrying continues where this batch left off.
    for (let batch = 0; batch < 10; batch++) {
      const { data: paths, error } = await server.rpc(
        'account_deletion_photo_paths',
        account,
      );
      if (error) return empty(503);

      if (paths.length === 0) {
        const { error: deletionError } = await server.auth.admin.deleteUser(
          user.id,
        );
        if (deletionError && deletionError.code !== 'user_not_found') {
          return empty(503);
        }
        return empty(204);
      }

      const { error: storageError } = await storage.remove(
        paths.map(({ path }) => path),
      );
      if (storageError) return empty(503);
    }

    return empty(503);
  };
}

import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { revokeAppleAuthorization } from './apple.js';
import { createDeleteAccountHandler } from './handler.js';

const appleConfig = {
  clientId: 'com.ahinarium.stillme',
  teamId: Deno.env.get('APPLE_TEAM_ID'),
  keyId: Deno.env.get('APPLE_KEY_ID'),
  privateKey: Deno.env.get('APPLE_PRIVATE_KEY'),
};

const server = createClient(
  Deno.env.get('SUPABASE_URL'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  { auth: { persistSession: false, autoRefreshToken: false } },
);

Deno.serve(
  createDeleteAccountHandler({
    server,
    revokeApple: (code, subject) =>
      revokeAppleAuthorization({ code, subject, config: appleConfig }),
  }),
);

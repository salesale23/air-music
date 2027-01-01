# Supabase Discord Auth (Air desktop)

Supabase project: https://ifwhhnhxlncmqergutke.supabase.co
Publishable key only (never a secret/service-role key in the app).

Flow (PKCE, desktop):
1. Click Discord on the Air login screen.
2. Electron main generates a PKCE verifier/challenge, opens the system browser to
   /auth/v1/authorize?provider=discord&code_challenge=...&code_challenge_method=s256&redirect_to=http://localhost:43821/callback
3. Supabase redirects the browser to http://localhost:43821/callback?code=...
4. Main exchanges the code at /auth/v1/token?grant_type=pkce, stores the session
   in userData/auth/ (0600) and mirrors an AuthTokens session into the encrypted
   auth session store, so Air keeps the user signed in across restarts (with
   refresh-token rotation when near expiry).
5. Logout revokes the Supabase session (POST /auth/v1/logout) and clears local storage.

Required Supabase dashboard setup:
- Authentication -> Providers -> Discord: enabled, with Discord client id/secret.
- Authentication -> URL Configuration -> Redirect URLs: add
  http://localhost:43821/callback
  (exact match, including the port).

Note: the app cannot add this redirect for you - it must be added in the dashboard
for the browser redirect to be accepted.

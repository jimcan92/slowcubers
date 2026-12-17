# Steps only you (Jimcan) can do

Until these are done the site runs in **timer-only mode** (no login, sync, ranks or store) and
everything else is built and tested against local mocks (PGlite database, test login, mock WCA
server). Nothing here has been done for you: no accounts, no terms accepted, nothing public.

All secrets go into one file on the server, never in chat or git:

    mkdir -p ~/.config/slowcubers && touch ~/.config/slowcubers/env && chmod 600 ~/.config/slowcubers/env
    nano ~/.config/slowcubers/env

The service reads it (`EnvironmentFile=-%h/.config/slowcubers/env`, already set by the manager).
After editing: `systemctl --user restart slowcubers`, then open https://cubers.jimcan.net/api/health.

Generate the auth secret once:

    echo "BETTER_AUTH_SECRET=$(openssl rand -base64 32)" >> ~/.config/slowcubers/env

## 1. Supabase (database + photo storage)

1. https://supabase.com → New project **slowcubers-prod**, region Southeast Asia (Singapore),
   free tier, strong DB password (save it in your password manager).
2. Same again for **slowcubers-staging**.
3. In prod: Project Settings → Database → Connection string → **Transaction pooler** (port 6543).
   Add to the env file:

       DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres

4. Project Settings → API: add

       SUPABASE_URL=https://<ref>.supabase.co
       SUPABASE_SERVICE_ROLE_KEY=<service_role key>   # server only; never in the browser

5. Storage → New bucket `listing-photos`, **Private**.
6. Put the staging values in `~/.config/slowcubers/env.staging` (same keys) for load tests.
7. Then tell Claude "Supabase ready": it runs `pnpm db:migrate` against it.

## 2. Google login

1. https://console.cloud.google.com → New project "SlowCubers".
2. Google Auth Platform → Branding: app name SlowCubers, support email, home page
   `https://cubers.jimcan.net/`, privacy policy `https://cubers.jimcan.net/privacy`, terms
   `https://cubers.jimcan.net/terms`, authorized domain `jimcan.net`. Audience: **External**.
3. Data access: scopes `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` only.
4. Clients → Create client → Web application. Authorized redirect URI:
   `https://cubers.jimcan.net/api/auth/callback/google`
5. Env file:

       GOOGLE_CLIENT_ID=...
       GOOGLE_CLIENT_SECRET=...

6. While in "Testing", add your Gmail and the beta testers as test users. Publishing + brand
   verification (needs jimcan.net verified in Google Search Console) is a **Gate 2** step.

## 3. Facebook login (Meta for Developers)

1. https://developers.facebook.com → My Apps → Create app → use case **Authenticate and request
   data from users with Facebook Login**. Name "SlowCubers".
2. Facebook Login → Settings → Valid OAuth Redirect URIs:
   `https://cubers.jimcan.net/api/auth/callback/facebook`
3. Permissions: `public_profile` and `email` only (no App Review needed).
4. App settings → Basic: Privacy Policy URL `https://cubers.jimcan.net/privacy`,
   User data deletion → Data deletion callback URL
   `https://cubers.jimcan.net/api/facebook/data-deletion`, app icon, category.
5. Env file:

       FACEBOOK_CLIENT_ID=<App ID>
       FACEBOOK_CLIENT_SECRET=<App Secret>

6. Keep it in Development mode for the private beta (add testers under App roles).
   Switching to **Live** is a Gate 2 step.

## 4. WCA OAuth app (WCA ID claim)

1. Logged in to your WCA account: https://www.worldcubeassociation.org/oauth/applications/new
2. Name "SlowCubers", redirect URI `https://cubers.jimcan.net/api/auth/oauth2/callback/wca`,
   scopes `public`.
3. Env file:

       WCA_CLIENT_ID=...
       WCA_CLIENT_SECRET=...

4. Before Gate 2: send the email to software@ and dataprotection@worldcubeassociation.org
   (draft will be in `docs/launch/wca-email.md`).

## 5. Cloudflare Turnstile

1. Cloudflare dashboard → Turnstile → Add widget, hostname `cubers.jimcan.net`, Managed.
2. Env file:

       PUBLIC_TURNSTILE_SITE_KEY=...
       TURNSTILE_SECRET=...

## 6. People and policy

- Pick 2–3 moderators from the FB group (they log in once; Claude or you promote them in `/admin`).
- Confirm you are the Data Protection Officer and which contact email shows on `/privacy`
  (set `DPO_EMAIL=...` in the env file).

## Gates (public steps — yours)

- **Gate 1 private beta:** invite mods + 20–30 cubers; manual phone timer check (difference
  under 0.02 s vs a stopwatch on your phone and two budget Androids).
- **Gate 2 public launch:** approve privacy notice / terms / store rules / Child PIA drafts in
  `docs/launch/`, Google brand verification, Meta Live, WCA email, then tell Claude to remove
  noindex (`ALLOW_INDEXING=1`).

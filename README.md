# APCSNLR Accounts

Web accounting app (mobile and desktop). Site: GitHub Pages (`docs/`). Data: your private Google Sheet.

## Setup (one time)

1. **Sheet**: create a new Google Sheet. Extensions → Apps Script → paste `apps-script/Code.gs` → Save → run `setup` once and allow access.
2. **Google Client ID**: console.cloud.google.com → new project → Google Auth Platform: fill app name, audience External, publish → Clients → Create client → Web application.
   Authorized JavaScript origins: `https://YOUR-GITHUB-USERNAME.github.io`
3. Apps Script → Project Settings → Script properties: `CLIENT_ID` = the client ID.
4. Apps Script → Deploy → New deployment → Web app. Execute as **Me**, access **Anyone**. Copy the `/exec` URL.
5. Put the URL and client ID in `docs/config.js` (neither is a password).
6. GitHub → Settings → Pages → Deploy from a branch → `main`, `/docs`.
7. Open the site, sign in. Settings → (optional) turn on encryption **first**, then Import backup file.

## Diary

Diary tab: stock from State, yearly dues (admin sets), division-wise distribution, collection and balance. Use **Collect** so the receipt goes into the cash book and the party balance together.

## Deploy with clasp (replaces steps 1, 3, 4)

First do step 2, and switch on the Apps Script API at https://script.google.com/home/usersettings. Then in Google Cloud Shell (https://shell.cloud.google.com):

```bash
git clone https://github.com/sivapnlr80-cpu/apcsnlr-accounts
```

```bash
bash apcsnlr-accounts/scripts/deploy.sh YOUR-CLIENT-ID.apps.googleusercontent.com
```

Run `setup` once in the editor it prints. To update later, `git pull` and run the same command.

## Users

Admins add or remove users in Settings (roles: `admin`, `editor`, `viewer`). `viewer` sees Dashboard, Ledger, reports and Diary abstract, with downloads. Do not share the Sheet itself with members.

## Security

- HTTPS, Google sign-in, server-side token and role checks on every request.
- Audit tab records every change; period lock; 15 minute idle sign-out.
- Optional AES-256-GCM encryption (PBKDF2, 600k iterations): particulars, heads and amounts are unreadable in the Sheet. Dates, ids, opening balances and custom head names stay readable. A lost passphrase cannot be recovered. On phones with fingerprint / Face ID, the unlock screen can remember it on that device, asked for after the biometric check. Where the browser cannot bind it to the biometric (no WebAuthn PRF), a non-exportable key is kept on the device and the check is enforced by the app only.
- Not a certified or audited banking system. Turn on 2-Step Verification for every user.

After changing `Code.gs`: Deploy → Manage deployments → edit → New version.

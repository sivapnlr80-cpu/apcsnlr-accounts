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

Admins add or remove users in Settings (roles: `admin`, `editor`, `viewer`). `viewer` sees Dashboard, Ledger, reports and Diary abstract, with downloads. Any other Google account can sign in and see only Dashboard, Receipts & Payments and Trial Balance, without downloads. Do not share the Sheet itself with members.

## Security

- HTTPS, Google sign-in, server-side token and role checks on every request.
- Audit tab records every change; period lock; 15 minute idle sign-out.
- Optional AES-256-GCM encryption (PBKDF2, 600k iterations): particulars, heads and amounts are unreadable in the Sheet. Dates, ids, opening balances and custom head names stay readable. A lost passphrase cannot be recovered.
- Fingerprint / Face ID login (optional, per device): after a Google sign-in the app can register the device for 30 days, with no Google sign-in or passphrase in that time. The check is enforced on the device, so keep the screen lock on. Lost phone: remove the user, or delete the row in the Sheet's `Devices` tab.
- For speed on slow networks the last data received is kept in the browser and shown while the latest loads; Sign out (also the 15 minute idle one) removes it. On a shared computer, always sign out. Without encryption that copy is readable to someone with access to the browser.
- Not a certified or audited banking system. Turn on 2-Step Verification for every user.

After changing `Code.gs`: Deploy → Manage deployments → edit → New version.

Settings can set a passphrase that is asked before saving entries, Day Book changes and Diary changes (checked by the server). It does not encrypt data.

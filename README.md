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

Admins add or remove users in Settings. The server sends each role only its own data:

| Role | Sees |
|---|---|
| no login | the home page |
| guest (any Google account) | news and events, and a form to ask for employee access |
| `employee` | news and events, and yearly income and expenses by head |
| `viewer` (EC member) | all accounts and the diary abstract, read only, with downloads |
| `maker` | the accounts without meetings; adds entries and heads; an entry counts only after an admin passes it in Settings > Pass entries with the passphrase, and the Maker can correct it until then. Kept in the Sheet's `MakerLog` tab and shown in Settings > Maker log |
| `editor`, `admin` | the accounts with meetings, with entry; `admin` also has Settings and access requests |

Heads added in Settings are shown to employees together as "Other". With encryption on, the server cannot read the amounts, so employees get no summary. Do not share the Sheet itself with members.

## Coop Audit Desk

`docs/audit/` is the audit app: https://connectcoops.sivapnlr80.workers.dev/AuditDesk. Visitors see only its first page. Roles `employee`, `viewer`, `maker`, `editor` and `admin` can open it, each with their own audits only, kept in the Sheet's `Desk` tab. Never commit a society's data or a backup file here.

`app.js`, `engine.js` and `format.js` read scans and make the reports; `desk.js` has the guided screens (typing receipts and payments, last year's report page by page). Tests: `node --test "tests/*.test.js"`.

Reading photos and PDFs needs an Anthropic API key. In Cloudflare: Workers & Pages → connectcoops → Settings → Variables and Secrets → add a **Secret** named `ANTHROPIC_API_KEY`. `worker/index.js` uses it; the model is `AI_MODEL` in `wrangler.jsonc`. Limits: 20 requests a day for one person (none for admins), 600 for all (`DESK_AI_EACH`, `DESK_AI_ALL` in `Code.gs`).

Without that key the free open models are used. Admins see their credits in Settings → AI usage: the worker reports each reading's credits, `deskUsed` in `Code.gs` adds them up. When the free credits are finished, the free Gemini tier reads if a **Secret** `GEMINI_API_KEY` is set (models: `GEMINI_MODEL` in `wrangler.jsonc`, tried in order). Google can use free-tier pages to improve its products. If a model changes, set its `rate` in `worker/index.js` from Cloudflare's price list.

After changing a file in `docs/audit`, raise its `?v=` number in `index.html` and `site.js`.

## Security

- HTTPS, Google sign-in, server-side token and role checks on every request.
- Audit tab records every change; period lock; 5 minute idle sign-out.
- Optional AES-256-GCM encryption (PBKDF2, 600k iterations): particulars, heads and amounts are unreadable in the Sheet. Dates, ids, opening balances and custom head names stay readable. A lost passphrase cannot be recovered.
- Fingerprint / Face ID login (optional, per device): after a Google sign-in the app can register the device for 30 days, with no Google sign-in or passphrase in that time. The check is enforced on the device, so keep the screen lock on. Lost phone: remove the user, or delete the row in the Sheet's `Devices` tab.
- For speed on slow networks the last data received is kept in the browser and shown while the latest loads; Sign out (also the 5 minute idle one) removes it. On a shared computer, always sign out. Without encryption that copy is readable to someone with access to the browser.
- Not a certified or audited banking system. Turn on 2-Step Verification for every user.

After changing `Code.gs`: Deploy → Manage deployments → edit → New version.

Settings can set a passphrase that is asked before saving entries, Day Book and Diary changes, changing the lock date, opening balances or account heads, adding or removing users, turning encryption off and clearing the login log (checked by the server). Each person who can enter may set up passkeys (fingerprint, screen lock, Google Password Manager) in Settings to use in its place; the server checks the signature, and removing the user removes them. News and events do not need it. It does not encrypt data.

Weekly backup file: an admin chooses a folder (or Downloads) in Settings > Backup & security. It is saved once a week when an admin opens the accounts on that device.

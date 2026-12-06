# SmartCare HMS — Deployment & Operations Guide

> The hosted demo runs on made-up sample data (`DEMO_MODE=true`) and blocks the demo administrator password (`ALLOW_DEMO_ADMIN=false`). Do not deploy with `DEMO_MODE=true` or with the sample accounts if the system will hold real patient data.

---

## Live demo

- **Site and API (Cloudflare Pages + Workers):** https://smartcare-hospital-tyr.pages.dev
- **Health check:** https://smartcare-hospital-tyr.pages.dev/api/health

---

## Architecture

1. **Front end.** React, Vite and Tailwind, built to `frontend/dist` and served by Cloudflare Pages. Security headers are in `frontend/public/_headers`.
2. **API.** A Hono Worker, bundled by `npm run build:worker` to `frontend/dist/_worker.js`. Pages serves it with the site, so the API lives on the same origin under `/api` and no CORS configuration is needed.
3. **Database.** One D1 database, `smartcare-db`. Its schema and sample data are in `worker/migrations`.

All three are tied together in `wrangler.jsonc`.

---

## 1. Database

Create the database once and put the returned ID into `wrangler.jsonc`:

```bash
npx wrangler d1 create smartcare-db
```

Apply the migrations to it:

```bash
npm run db:migrate:remote
```

`0002_seed.sql` creates the sample patients and staff. Skip it for a deployment that is not a demo.

---

## 2. Secrets and variables

| Name | Where | Purpose |
| :--- | :--- | :--- |
| `JWT_SECRET` | Secret | Signs the access and refresh tokens. Required. |
| `DEMO_MODE` | `wrangler.jsonc` → `vars` | With `"true"`, a password-reset request returns the link in the response, because no mail is sent. |
| `ALLOW_DEMO_ADMIN` | `wrangler.jsonc` → `vars` | With `"false"`, the password `admin123` is refused on staff and administrator accounts. |

Set the secret with:

```bash
npx wrangler pages secret put JWT_SECRET --project-name smartcare-hospital
```

The database binding is the `DB` entry under `d1_databases` in `wrangler.jsonc`.

---

## 3. Deploy

```bash
npm install
npm --prefix frontend install
npm run deploy
```

`npm run deploy` builds the site and the Worker, then runs `wrangler pages deploy`.

---

## 4. Check the deployment

1. Open `https://<project>.pages.dev/api/health`. It should answer `{"status":"ok", …, "runtime":"cloudflare-workers-d1"}`.
2. Send a bad request, for example a sign-in with a wrong password. The answer should be a JSON object with a `detail` field.
3. Sign in as a demo account, book a token, then open `/display` as `dr.sharma` and check that the token appears.

---

## 5. Administrator accounts

The sample data has no administrator. To create the first one on the live database, give an existing account the role:

```bash
npx wrangler d1 execute smartcare-db --remote --command "UPDATE users SET role = 'admin', is_staff = 1 WHERE username = '<account>';"
```

After that, staff and administrator accounts can be created from `/admin/manage`. Use a strong password for any account you promote: `ALLOW_DEMO_ADMIN=false` only blocks `admin123`.

---

## Sandbox accounts (live demo)

The live demo exposes non-administrator roles only:

| Role | Username | Password |
| :--- | :--- | :--- |
| Patient | `rahul.kumar` | `Patient@Demo26` |
| Doctor | `dr.sharma` | `Doctor@Demo26` |
| Reception | `reception.desk` | `Reception@Demo26` |
| Blood bank | `bloodbank.staff` | `BloodBank@Demo26` |

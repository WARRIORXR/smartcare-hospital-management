# SmartCare HMS — Hospital Management & Patient Care System

[![SmartCare HMS CI](https://github.com/WARRIORXR/smartcare-hospital-management/actions/workflows/ci.yml/badge.svg)](https://github.com/WARRIORXR/smartcare-hospital-management/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/badge/Release-v2.0.0-indigo.svg)](https://github.com/WARRIORXR/smartcare-hospital-management/releases/tag/v2.0.0)

> **Synthetic demo only**
> Every patient, token, medical record, prescription, blood unit and invoice in this repository and on the hosted demo is made-up sample data. The project is a portfolio piece and is not certified for real patients or clinical use.

SmartCare HMS is a full-stack hospital portal for patients and clinical staff running natively on **Cloudflare Pages**, **Cloudflare Workers (Hono)**, and **Cloudflare D1**. A patient takes an OPD token or advance slot, tracks the live queue, and keeps prescriptions, lab reports, blood requisitions and itemized PDF bills under one ID. Staff work on the same D1 database from the reception desk, doctor queue, ward board, blood bank, and billing counter.

---

## Screenshots

| Sign in | The patient's token pass |
| :---: | :---: |
| ![Sign in](./docs/screenshots/01-sign-in.png) | ![Token pass](./docs/screenshots/02-token-pass.png) |

| The doctor's queue | Ward beds |
| :---: | :---: |
| ![Doctor queue](./docs/screenshots/03-doctor-queue.png) | ![Ward beds](./docs/screenshots/04-ward-beds.png) |

The lounge display, which repeats the token number from the pass:

![Queue display](./docs/screenshots/05-queue-display.png)

---

## Live demo

| | |
| :--- | :--- |
| Site and API (Cloudflare Pages + `_worker.js` + D1) | https://smartcare-hospital-tyr.pages.dev |
| Health check (`{"status":"ok","service":"smartcare-hms-api","runtime":"cloudflare-workers-d1"}`) | https://smartcare-hospital-tyr.pages.dev/api/health |

---

## Demo accounts

When `VITE_DEMO_MODE=true`, the `/login` page fills these accounts with one click. Administrator quick login is disabled (`ALLOW_DEMO_ADMIN=false`), and no administrator user is seeded in `0002_seed.sql`.

| Role | Username | Password | Can use |
| :--- | :--- | :--- | :--- |
| Patient | `rahul.kumar` | `Patient@Demo26` | Portal, OPD tokens and advance slots, passes, care journey, own records, own invoices, blood requests |
| Doctor | `dr.sharma` | `Doctor@Demo26` | OPD queue, duty and leave, records, admissions, blood requests, lounge display |
| Reception | `reception.desk` | `Reception@Demo26` | Walk-in tokens, ward beds and admissions, invoices, lounge display |
| Blood bank | `bloodbank.staff` | `BloodBank@Demo26` | Blood stock, batches, donors, blood requests |

The seed also includes four additional doctors (`dr.patel`, `dr.verma`, `dr.gupta`, `dr.iyer`), sharing the doctor password, and patients `patient1` through `patient4`, sharing the patient password.

The administrator pages (`/admin/dashboard`, `/admin/analytics`, `/admin/manage`) are hidden on the public demo; see [Trying the admin pages locally](#trying-the-admin-pages-locally) or [DEPLOYMENT.md](./DEPLOYMENT.md) to promote an account.

---

## Tech stack

- **Front end**: React 19, React Router 7, Tailwind CSS 3, Vite 8, Chart.js 4, Lucide React, `qrcode.react`, Axios
- **Back end (Worker API)**: Hono 4 (`_worker.js` bundled via esbuild), Web Crypto API (`PBKDF2-SHA256` & `HMAC-SHA256` JWT), `pdf-lib` for PDF receipts & analytics reports
- **Database & Hosting**: Cloudflare D1 (`smartcare-db`, 23 application tables), Cloudflare Pages + Workers Functions
- **Quality & CI**: TypeScript 5 (`tsc --noEmit`), `oxlint`, GitHub Actions ([.github/workflows/ci.yml](./.github/workflows/ci.yml))

---

## Codebase structure

| Path | What it holds |
| :--- | :--- |
| `frontend/src/App.jsx` | Client router, lazy-loaded route chunks (`React.lazy` + `Suspense`), and role-based `ProtectedRoute` guards |
| `frontend/src/pages/` | Role portals under `public/`, `patient/`, `doctor/`, `reception/`, `admin/`, `beds/`, `bloodbank/`, `billing/`, `records/`, plus `Login`, `Register`, `ForgotPassword`, `ResetPassword`, `NotFound` |
| `frontend/src/components/common/` | Shared UI (`Navbar`, `QueuePreview`, `TokenTicket`, `CareTimeline`, `Modal`, `ConfirmDialog`, `LanguageSwitcher`, `PatientJourneyModal`, `ErrorBoundary`) |
| `frontend/src/services/` | Axios client with `/api` base URL and JWT refresh rotation (`api.js`), plus module API clients |
| `frontend/public/` | Cloudflare Pages security headers (`_headers`) and `/api/*` Worker routing rules (`_routes.json`) |
| `worker/src/index.ts` | Hono application entrypoint, CORS, structured logging, error handler, `/api/health`, and route mounts |
| `worker/src/auth.ts` | Web Crypto PBKDF2-SHA256 hashing (`100,000` iterations), JWT signing/verification, and token blacklist enforcement |
| `worker/src/routes/` | REST endpoints: `accounts.ts`, `opd.ts`, `beds.ts`, `bloodbank.ts`, `records.ts`, `billing.ts` |
| `worker/migrations/` | D1 schema (`0001_schema.sql` — 23 tables) and synthetic seed (`0002_seed.sql`) |
| `wrangler.jsonc` | Cloudflare Pages build directory (`frontend/dist`), D1 binding (`DB` → `smartcare-db`), and `vars` (`DEMO_MODE`, `ALLOW_DEMO_ADMIN`) |
| `unslop-story/` | Interactive UI transformation story (`story.html`) and rendered MP4 preview (`unslop-story.mp4`) |
| `DEPLOYMENT.md` | Cloudflare D1 migration, `JWT_SECRET` provisioning, deployment, and admin setup guide |

```mermaid
flowchart LR
    U[Patient or staff signs in] --> JWT[JWT: 15-minute access, 24-hour refresh]
    JWT --> OPD[OPD queue and advance slots]
    OPD --> ALERT[Alerts for the next three waiting]
    OPD --> REC[Records, prescriptions, lab reports]
    OPD --> BEDS[Ward beds and admissions]
    OPD --> BLOOD[Blood requests and donors]
    OPD --> BILL[Invoices and PDF receipts]
    BEDS --> BILL
    REC & BEDS & BLOOD & BILL --> JOURNEY[Care journey timeline]
```

---

## Worker API surface

All backend routes are served under `/api` from the same origin by [worker/src/index.ts](./worker/src/index.ts):

| Prefix | Responsibility |
| :--- | :--- |
| `GET /api/health` | Service and `cloudflare-workers-d1` runtime health check |
| `/api/accounts/*` & `/api/auth/*` | Login, JWT refresh/logout, patient registration, password reset, profiles, departments, doctors, staff, leave, feedback, analytics & CSV/PDF export, audit logs, patient journey |
| `/api/opd/*` | Clinic time-slot capacity, token generation/cancellation, doctor queue (`call-next`, `complete`, `skip`), queue notifications, lounge display API |
| `/api/beds/*` | Ward/bed overview and CRUD, bed status updates, auto-admit and inpatient discharge |
| `/api/bloodbank/*` | Live 8-group ABO/Rh stock, batch ledger, compatible donor matching, blood requests |
| `/api/records/*` | Consultation notes, prescriptions, and lab attachment uploads/downloads (`<= 5 MB`) |
| `/api/billing/*` | Itemized OPD + inpatient billing invoice creation, payment recording, and PDF receipt export |

---

## What is implemented

**Sign-in and access**
- 15-minute access tokens and 24-hour refresh tokens signed with `JWT_SECRET`. Refreshing issues a new token pair, and signing out adds tokens to `token_blacklist`.
- Passwords are hashed with PBKDF2-SHA256 (`100,000` iterations). New passwords require at least 8 characters and reject numeric-only, common, or username-similar strings.
- Public self-registration creates patient accounts only; staff and doctor accounts are created by an administrator.
- Ownership and RBAC checks run on every protected Worker endpoint; denied accesses are logged to `audit_logs`.
- `ALLOW_DEMO_ADMIN=false` rejects `admin123` for staff and administrator accounts.

**Queues and appointments**
- Same-day OPD tokens and advance time slots up to 30 days ahead, honoring slot capacity, consultation duration, and doctor leave dates.
- Queue progression writes in-app proximity alerts for the next three waiting patients.
- The waiting-lounge display (`/display`, `/display/:doctorId`) shows the active token, room number, and upcoming queue without patient names.

**Records, wards, blood bank, billing**
- Visit notes, structured prescriptions, and lab attachments stored in D1 (`PDF`, `PNG`, or `JPG`, up to `5 MB`).
- Wards (`All wards`, `General`, `ICU`, `Private`, `Emergency`) and beds (`available`, `occupied`, `cleaning`) with ward/bed filters, first-free-bed auto-admission, and discharge bed release.
- 8-group ABO/Rh blood bank stock tracking (`< 3` unit safety threshold), batch expiry dates, donor registry, and compatible-donor matching on urgent requests.
- Combined consultation, ward-stay, and custom procedure invoices with server-calculated totals and downloadable `pdf-lib` PDF receipts.

**Administration & monitoring**
- Executive KPIs, 7-day OPD attendance chart, status/clinic/ward/blood breakdowns, and CSV/PDF summary exports.
- Searchable and filterable PHI/auth audit log (`audit_logs`).
- Every Worker API error uses the unified `{ "detail": "…", "field": "…" }` payload shape.

---

## Continuous integration

Every push and pull request against `main` runs [.github/workflows/ci.yml](./.github/workflows/ci.yml):
1. `npm --prefix frontend run lint` (`oxlint`)
2. `npm run typecheck` (`tsc --noEmit` on Worker TypeScript)
3. `npm run build` (`vite build` + `esbuild` bundle to `frontend/dist/_worker.js`)

---

## Local development

Prerequisites: **Node.js 22.12+** (or Node 22 LTS).

```bash
# 1. Install root (Wrangler, Hono, TypeScript) & front-end dependencies
npm install
npm --prefix frontend install

# 2. Configure local Worker secrets (.dev.vars is gitignored)
cp .dev.vars.example .dev.vars
#    Set JWT_SECRET in .dev.vars to a long random string

# 3. Initialize & seed local Cloudflare D1 (23 tables + sample data)
npm run db:migrate:local

# 4. Build both front end + Worker and start Wrangler Pages Dev
npm run dev
```

Open `http://127.0.0.1:8788`.

For Vite HMR while keeping the local Worker API running: keep `npm run dev` active on port `8788`, and run `npm --prefix frontend run dev` on `http://localhost:5173` (which proxies `/api` to `127.0.0.1:8788`).

### Available scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Build UI + Worker and run local `wrangler pages dev` |
| `npm run build` | Run `build:frontend` (`vite build`) then `build:worker` (`_worker.js`) |
| `npm run build:frontend` | Build React app into `frontend/dist` |
| `npm run build:worker` | Bundle `worker/src/index.ts` into `frontend/dist/_worker.js` |
| `npm run typecheck` | Run TypeScript typecheck on the Worker |
| `npm run cf-typegen` | Regenerate `worker-configuration.d.ts` from `wrangler.jsonc` |
| `npm --prefix frontend run lint` | Run `oxlint` across `frontend/` |
| `npm run db:migrate:local` | Apply `worker/migrations` to local D1 |
| `npm run db:migrate:remote` | Apply `worker/migrations` to remote `smartcare-db` |
| `npm run deploy` | Build UI + Worker and deploy to Cloudflare Pages |

> Note: Running `npx vite build` directly inside `frontend/` empties `frontend/dist/`. Always run `npm run build:worker` (or `npm run build` at repo root) afterwards so `_worker.js` is included before serving or deploying.

### Trying the admin pages locally

Because `0002_seed.sql` ships without an administrator account, promote a local account in D1 to inspect `/admin/*`:

```bash
npx wrangler d1 execute smartcare-db --local --command "UPDATE users SET role = 'admin', is_staff = 1 WHERE username = 'reception.desk';"
```

Sign in as `reception.desk` (`Reception@Demo26`) and visit `/admin/dashboard` or `/admin/manage`. Revert afterwards by setting `role = 'reception'` and `is_staff = 0`. For production deployment and remote admin promotion steps, see [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## Role access

| Page & routes | Patient | Doctor | Reception | Blood bank | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Portal, tokens, slots, doctors, passes (`/patient/*`) | ✓ | | | | |
| Care journey (`/patient/journey`, `/patient/journey/:patientId`) | Own | ✓ | ✓ | ✓ | ✓ |
| Doctor's queue (`/doctor/dashboard`) | | ✓ | | | |
| Reception desk (`/reception/dashboard`) | | | ✓ | | ✓ |
| Medical records (`/records`) | Own | ✓ | | | ✓ |
| Write a record (`/records/new`) | | ✓ | | | ✓ |
| Invoices (`/billing`) | Own | ✓ | ✓ | | ✓ |
| New invoice (`/billing/new`) | | ✓ | ✓ | | ✓ |
| Ward beds & inpatients (`/beds`, `/beds/inpatients`) | | ✓ | ✓ | | ✓ |
| Blood stock & donors (`/bloodbank`, `/bloodbank/stock`, `/bloodbank/donors`) | | ✓ | | ✓ | ✓ |
| Blood requests (`/bloodbank/requests`) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lounge display (`/display`, `/display/:doctorId`) | | ✓ | ✓ | | ✓ |
| Administration (`/admin/dashboard`, `/admin/analytics`, `/admin/manage`, `/admin/beds`, `/admin/bloodbank`) | | | | | ✓ |

---

## Limitations and future work

1. **Polling updates**: Live queue, ward, blood stock, and analytics pages poll over HTTP every 5s or 15s (`usePolling`) rather than using WebSockets.
2. **In-app notifications**: Proximity alerts write database rows; SMS/WhatsApp fields remain simulated.
3. **Demo password reset**: With `DEMO_MODE=true`, password-reset requests return the reset link in the API response because no email provider is attached.
4. **No Worker auth rate limiting**: Repeated failed sign-in attempts are audited but not rate-limited in the Worker.
5. **No Worker automated tests**: `npm run typecheck` and `oxlint` run in CI, while automated backend integration tests were retired with the legacy Django backend.
6. **Partial translation coverage**: English, Hindi, and Punjabi translations cover shared labels and navigation via `LanguageSwitcher`; full page prose remains primarily English.
7. **Demo-grade data**: Real patient deployments would require disabling `DEMO_MODE`, removing `0002_seed.sql`, tightening CSP (`_headers`), adding MFA, and conducting compliance/security review.

---

## License

Released under the [MIT License](./LICENSE).

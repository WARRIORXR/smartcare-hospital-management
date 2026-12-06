# SmartCare HMS — Hospital Management & Patient Care System

[![SmartCare HMS CI](https://github.com/WARRIORXR/smartcare-hospital-management/actions/workflows/ci.yml/badge.svg)](https://github.com/WARRIORXR/smartcare-hospital-management/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/badge/Release-v2.0.0-indigo.svg)](https://github.com/WARRIORXR/smartcare-hospital-management/releases/tag/v2.0.0)

> **Synthetic demo only**
> Every patient, token, medical record, prescription, blood unit and invoice in this repository and on the hosted demo is made-up sample data. The project is a portfolio piece and is not certified for real patients or clinical use.

SmartCare HMS is a portal for the patients and staff of a small hospital. A patient takes an OPD token, follows the queue, and keeps their prescriptions, lab reports and bills under one ID. Staff work on the same record from the reception desk, the doctor's queue, the ward board, the blood bank and billing.

It is deployed as one Cloudflare Pages project: a React front end, with a Hono Worker and a D1 database behind `/api`.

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
| Site and API (Cloudflare Pages + Workers) | https://smartcare-hospital-tyr.pages.dev |
| Health check | https://smartcare-hospital-tyr.pages.dev/api/health |

---

## Demo accounts

The sign-in page fills these in with one click. Administrator login is disabled on the public demo.

| Role | Username | Password | Can use |
| :--- | :--- | :--- | :--- |
| Patient | `rahul.kumar` | `Patient@Demo26` | Portal, OPD tokens and advance slots, passes, care journey, own records, own invoices, blood requests |
| Doctor | `dr.sharma` | `Doctor@Demo26` | OPD queue, duty and leave, records, admissions, blood requests, lounge display |
| Reception | `reception.desk` | `Reception@Demo26` | Walk-in tokens, ward beds and admissions, invoices, lounge display |
| Blood bank | `bloodbank.staff` | `BloodBank@Demo26` | Blood stock, requests, donors |

The seed also holds four more doctors (`dr.patel`, `dr.verma`, `dr.gupta`, `dr.iyer`), which share the doctor password, and `patient1` to `patient4`, which share the patient password.

The administrator pages (analytics and exports, staff and clinics, audit log) are not on the public demo. [Local development](#trying-the-admin-pages-locally) explains how to open them.

---

## How it is put together

| Path | What it holds |
| :--- | :--- |
| `frontend/` | React 19, Vite and Tailwind. Pages are loaded on demand. |
| `worker/` | A Hono Worker: sign-in, role checks and the API under `/api`. PDF receipts and exports are drawn with `pdf-lib`. |
| `worker/migrations/` | The D1 schema and the sample data. |
| `wrangler.jsonc` | The Pages project: it serves `frontend/dist`, which includes the bundled Worker. |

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

## What is implemented

**Sign-in and access**
- 15-minute access tokens and 24-hour refresh tokens. The refresh token is replaced on every refresh, and signing out blacklists it.
- Passwords are hashed with PBKDF2 (100,000 iterations). A password needs at least 8 characters, may not be all digits, a common password, or close to the username.
- Registering always creates a patient account. Staff accounts are created by an administrator.
- A patient can only reach their own tokens, records and invoices. The worker checks ownership on every such request and records refused attempts in the audit log.
- `ALLOW_DEMO_ADMIN=false` blocks the password `admin123` on staff and administrator accounts.

**Queues and appointments**
- Same-day tokens and advance slots up to 30 days ahead, with time-slot capacity, the doctor's consultation length and leave days.
- When the queue moves, an in-app alert is written for each of the next three waiting patients.
- A lounge display shows the token being served in large type, the room to go to, and the next tokens. It never shows patient names.

**Records, wards, blood bank, billing**
- Visit notes, structured prescriptions and lab reports (PDF, PNG or JPG, up to 5 MB).
- Wards and beds with free, occupied and cleaning states. Admitting places a patient in the first free bed of the chosen ward type.
- Stock for the eight blood groups with batches and expiry dates. A request for a group under 3 units comes back with donors who can give that group.
- Invoices for consultations, ward stays and extra items, with PDF receipts.

**For the administrator**
- Hospital figures for the day and the week, exportable as CSV or PDF.
- An audit log of who created, changed, viewed, deleted or exported what, and of every sign-in, failed sign-in and password reset.

**API conventions**
- Every error response has the same shape: `{ "detail": "…", "field": "…" }`, where `field` is present when the error is about one input.
- Pages that show live figures ask the API every 5 or 15 seconds, and stop asking while the tab is in the background.

---

## Continuous integration

Every push and pull request against `main` runs [.github/workflows/ci.yml](./.github/workflows/ci.yml): the front end is linted, the Worker is typechecked, and the site and the Worker are built.

---

## Local development

You need Node.js 22.12 or later.

```bash
# 1. Install
npm install
npm --prefix frontend install

# 2. Local secrets
cp .dev.vars.example .dev.vars
#    set JWT_SECRET in .dev.vars to a long random string

# 3. Create and seed the local database (once)
npm run db:migrate:local

# 4. Run the site and the API together
npm run dev
```

Open http://127.0.0.1:8788.

To work on the front end with instant reload, keep `npm run dev` running and start `npm --prefix frontend run dev` as well, then open http://localhost:5173. It passes `/api` to port 8788.

Other commands:

| Command | |
| :--- | :--- |
| `npm run typecheck` | Typecheck the Worker |
| `npm --prefix frontend run lint` | Lint the front end |
| `npm run db:migrate:local` | Apply `worker/migrations` to the local database |
| `npm run deploy` | Build, then deploy to Cloudflare Pages |

If you run `npx vite build` inside `frontend/` on its own, run `npm run build:worker` from the root afterwards. The Vite build empties `frontend/dist`, which is where the bundled Worker lives.

### Trying the admin pages locally

The sample data has no administrator account. To open the admin pages, give one of the local demo accounts the administrator role:

```bash
npx wrangler d1 execute smartcare-db --local --command "UPDATE users SET role = 'admin', is_staff = 1 WHERE username = 'reception.desk';"
```

Then sign in as `reception.desk` and open `/admin/dashboard`. To undo it, set the role back to `reception` and `is_staff` to `0`.

---

## Role access

| Page | Patient | Doctor | Reception | Blood bank | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Portal, book a token, book a slot, doctors, passes | ✓ | | | | |
| Care journey (`/patient/journey`) | Own | ✓ | ✓ | ✓ | ✓ |
| Doctor's queue (`/doctor/dashboard`) | | ✓ | | | |
| Reception desk (`/reception/dashboard`) | | | ✓ | | ✓ |
| Medical records (`/records`) | Own | ✓ | | | ✓ |
| Write a record (`/records/new`) | | ✓ | | | ✓ |
| Invoices (`/billing`) | Own | ✓ | ✓ | | ✓ |
| New invoice (`/billing/new`) | | ✓ | ✓ | | ✓ |
| Ward beds (`/beds`) | | ✓ | ✓ | | ✓ |
| Blood stock and donors (`/bloodbank`) | | ✓ | | ✓ | ✓ |
| Blood requests (`/bloodbank/requests`) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lounge display (`/display`) | | ✓ | ✓ | | ✓ |
| Administration (`/admin/*`) | | | | | ✓ |

---

## Limitations and future work

1. **Live updates use polling.** Pages ask the API every 5 or 15 seconds over HTTP. Polling pauses in background tabs, but there are no WebSockets.
2. **Alerts are recorded, not sent.** The SMS and WhatsApp alerts are stored marked `simulated`; only in-app alerts reach the patient.
3. **No email service.** With `DEMO_MODE=true` the password-reset link is returned in the response instead of being mailed.
4. **No sign-in rate limit.** The Worker does not throttle repeated failed sign-ins.
5. **No automated tests for the Worker.** The Django test suite that covered the previous backend was retired with it.
6. **Partial translation.** The English, Hindi and Punjabi switcher covers the shared labels; page text is English.
7. **Not for real patients.** A clinical deployment would need, among other things, encryption at rest under a managed key, MFA, an audit review and formal compliance work.

---

## License

Released under the [MIT License](./LICENSE).

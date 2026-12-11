# CloudPulse

**Cloud operations and incident management for small engineering teams.**

CloudPulse watches a fleet of services (CPU, memory, response time and availability) against per-service thresholds. When a metric
crosses a threshold it **opens one incident per problem** (never a flood of duplicates), escalates it if things get worse, and notes
when the metric recovers. Engineers then work the incident through a validated lifecycle (open → acknowledged → investigating →
resolved), and every automated event and human action is recorded on a timeline.

> **The monitoring data is simulated.** CloudPulse does not connect to real cloud infrastructure. A built-in simulator generates
> metric samples around a per-service baseline, and the Simulation page lets you stage CPU spikes, memory pressure, latency or an
> outage. Everything downstream of the samples (threshold evaluation, incident creation, deduplication, escalation, dashboards) is
> real code working on real database records.

![Dashboard](docs/screenshots/dashboard.jpg)

---

## Contents

1. [Problem and approach](#problem-and-approach)
2. [Features](#features)
3. [Technologies](#technologies)
4. [Architecture](#architecture)
5. [Data model](#data-model)
6. [API overview](#api-overview)
7. [Setup](#setup)
8. [Running the app](#running-the-app)
9. [Testing](#testing)
10. [Screenshots](#screenshots)
11. [Demo walkthrough](#demo-walkthrough)
12. [Engineering decisions and trade-offs](#engineering-decisions-and-trade-offs)
13. [Security](#security)
14. [Bugs found and fixed during development](#bugs-found-and-fixed-during-development)
15. [Known limitations](#known-limitations)
16. [AI development experience](#ai-development-experience)
17. [Code0 tasks](#code0-tasks)

---

## Problem and approach

Small teams often learn about outages from customers. Full observability stacks are heavy to set up, and plain alerting tools tend
to fire the same alert again and again while a problem continues, which teaches people to ignore them.

CloudPulse focuses on the path from **signal to resolution**:

- **Thresholds are per service.** A batch worker at 85% CPU is normal; a checkout page at 85% is not.
- **One incident per problem.** While an incident for a service and metric is active, later breaches are folded into it (the breach
  count and latest value are updated, and severity escalates from medium to critical if needed) instead of opening new incidents.
  This is enforced by the database, not just application code.
- **Humans close incidents.** A recovered metric is noted on the timeline, but only a person can resolve, and resolving requires a
  resolution note, so the timeline explains what happened.
- **Everything is auditable.** Status changes, notes, escalations and recoveries go on the incident timeline; create, update and
  delete actions across the app go to an activity log.

## Features

**Authentication and access**

- Register and sign in with email and password (bcrypt hashing; JWT in an httpOnly, SameSite=Lax cookie), sign out, and protected
  routes on both the API and the client.
- Two roles: **admin** and **engineer**. Self-registration always creates an engineer. Only admins can delete services or pause the
  simulator.
- Brute-force protection on login and registration (rate limit), and the same error for an unknown email and a wrong password.

**Operations dashboard**

- Service health counts (healthy, warning, critical), active and resolved incidents, and mean time to resolve over 30 days.
- Fleet CPU, memory and response-time trends (1h, 6h or 24h; average and peak) and a health distribution chart.
- Services needing attention, recent incidents and recent activity. All figures are computed from the database and refresh
  automatically.

**Services**

- Create, edit and delete services with name, environment, owner team, URL, description, and warning and critical thresholds for
  CPU, memory and response time (validated on the client and the server; critical must be above warning).
- Search and filter by health and environment (server-side). Each service has a detail page with current metrics, threshold meters, metric
  history charts and its incidents.
- Editing thresholds immediately re-evaluates the service against its latest sample.
- A service with active incidents cannot be deleted (409), so incidents never point at nothing.

**Simulated monitoring engine**

- A background ticker records a sample for every service on an interval (15 s by default) with realistic jitter around each
  service's baseline.
- Each sample is evaluated against the service's thresholds. The result updates service health and opens, folds into, escalates or
  marks recovered the matching incident.
- **Simulation control panel**: pick a service and apply a scenario (Normal, CPU spike, Memory pressure, Latency, Outage) or set
  values with sliders that show the warning and critical markers. Applying records one sample immediately and shows what happened
  (for example "Opened INC-1006"). Admins can pause or resume the ticker.

**Incidents**

- Automated incidents from threshold breaches, and manually reported incidents.
- Lifecycle with validated transitions: open → acknowledged or investigating, acknowledged → investigating or resolved,
  investigating → resolved. Invalid transitions are rejected with a clear message; concurrent changes are detected (409) instead of
  silently overwriting each other.
- Timeline of every event; notes; a required resolution note; and a warning banner when you try to resolve while the metric is still
  breaching.
- Search by title, service or INC number; filter by status and severity; pagination.

**Activity log** of who did what, filterable by entity type.

**User experience**

- Dark, dense operations-console design built with Tailwind CSS v4 design tokens and IBM Plex Sans/Mono.
- Loading skeletons, empty states, error states with retry, toast notifications, confirmation dialogs for destructive actions.
- Responsive from 360 px up (card lists replace tables on phones; the sidebar becomes a drawer).
- Keyboard accessible: native `<dialog>` modals with focus handling, visible focus rings, ARIA labels, and status badges that always
  pair an icon and a label with color. Charts have a screen-reader data table.

## Technologies

| Layer    | Technology                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------- |
| Client   | React 19, TypeScript, Vite 8, React Router 8, TanStack Query 5, Tailwind CSS 4, Recharts 3, lucide-react, sonner        |
| Server   | Node.js 22, Express 5, TypeScript, Mongoose 9, Zod 4, jsonwebtoken, bcryptjs, helmet, express-rate-limit, cookie-parser |
| Database | MongoDB (local install, Docker, or MongoDB Atlas)                                                                       |
| Testing  | Vitest, Supertest, mongodb-memory-server, Testing Library, jsdom                                                        |
| Tooling  | npm workspaces, ESLint (typescript-eslint, react-hooks), Prettier, GitHub Actions CI, Docker and Docker Compose         |

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React SPA<br/>pages, components"]
        RQ["TanStack Query<br/>cache + polling"]
        UI --> RQ
    end

    subgraph Server["Express API (Node.js)"]
        MW["helmet, CORS, rate limits,<br/>cookie auth, request log"]
        R["Routers<br/>auth, services, incidents,<br/>simulation, dashboard, activity"]
        C["Controllers<br/>Zod validation"]
        ENG["Monitoring engine<br/>evaluator, ingest"]
        INC["Incident engine<br/>dedupe, escalate, recover"]
        WF["Incident workflow<br/>state machine"]
        SIM["Simulator<br/>interval ticker"]
        EH["Central error handler"]
        MW --> R --> C
        C --> ENG
        C --> WF
        SIM --> ENG
        ENG --> INC
        C -.-> EH
    end

    DB[("MongoDB<br/>users, services, metrics,<br/>incidents, counters, activity")]

    RQ -- "JSON over /api<br/>httpOnly session cookie" --> MW
    ENG --> DB
    INC --> DB
    WF --> DB
    C --> DB
```

**Request flow.** The React app talks only to `/api`. In development Vite proxies `/api` to the Express server; in production Express
serves the built client and the API from one origin, so the session cookie is first-party and no CORS is needed.

**Server layout.** The server is organised by feature module (`server/src/modules/<feature>`), each with its model, Zod schemas,
controller and routes. Logic that is worth testing on its own lives in pure functions:

- `monitoring/evaluator.ts`: decides the health of a sample and which metrics breach which threshold. No I/O.
- `incidents/transitions.ts`: the incident state machine.
- `incidents/incidentEngine.ts`: turns evaluation results into incident changes (open, fold in, escalate, mark recovered).
- `incidents/incidentWorkflow.ts`: human status changes with optimistic concurrency.
- `simulation/simulator.ts`: sample generation with an injectable random source, plus the ticker.

**Monitoring pipeline.** Every sample, whether from the ticker, the simulation panel or a new service, goes through the same path:

```mermaid
sequenceDiagram
    participant S as Simulator / control panel
    participant I as ingest.recordSample
    participant E as evaluator
    participant DB as MongoDB
    participant IE as incidentEngine
    S->>I: sample (cpu, memory, latency, up)
    I->>E: evaluateSample(sample, thresholds)
    E-->>I: health + breaches
    I->>DB: insert metric, update service health
    I->>IE: reconcileIncidents(service, breaches)
    IE->>DB: open new incident (unique index blocks duplicates)
    IE->>DB: or fold into active incident / escalate
    IE->>DB: or note recovery on the timeline
```

**Client layout.** `client/src/pages` holds route screens (lazy-loaded), `components/ui` the design-system primitives,
`components/status` and `components/charts` domain components, `queries` the TanStack Query hooks per resource, and `lib` the API
client, types and formatters. After a mutation, `invalidateOperationalData` refreshes every query that could be affected, so the
dashboard, lists and badges stay consistent. A global 401 handler sends you back to the login page when the session expires.

## Data model

| Collection   | Purpose            | Notable fields and indexes                                                                                                                                                   |
| ------------ | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`      | Accounts           | unique email, bcrypt `passwordHash` (never returned), `role`                                                                                                                 |
| `services`   | Monitored services | unique name, `thresholds` (warning and critical per metric), `health`, `latestMetrics`, current `breaches`, simulation baseline                                              |
| `metrics`    | Samples            | `{service, recordedAt}` index for history queries; TTL index removes samples after 7 days                                                                                    |
| `incidents`  | Incidents          | sequential `number` (INC-1001…), service name snapshot, severity, status, trigger (metric, threshold, values, breach count), timeline, acknowledgement and resolution fields |
| `counters`   | Atomic sequences   | used for incident numbers                                                                                                                                                    |
| `activities` | Audit log          | actor, action, entity type and id, message                                                                                                                                   |

**How duplicates are prevented.** An active automated incident carries `dedupeKey` (the metric name). A **partial unique index** on
`{service, dedupeKey}`, which applies only to documents where `dedupeKey` exists, allows at most one active incident per service and
metric. Resolving an incident removes its `dedupeKey`, so the next breach can open a new one. If two samples race, the loser gets a
duplicate-key error and is folded into the winner's incident. An integration test fires five concurrent breaches and checks that
exactly one incident exists.

## API overview

All endpoints are under `/api`. Responses are `{ "data": ..., "meta"?: ... }`; errors are
`{ "error": { "code", "message", "details"? } }` with the right HTTP status (400 validation, 401, 403, 404, 409 conflict, 413, 429,
500).

| Method | Path                       | Auth  | Description                                                                  |
| ------ | -------------------------- | ----- | ---------------------------------------------------------------------------- |
| GET    | `/health`                  | none  | Liveness and database status                                                 |
| POST   | `/auth/register`           | none  | Create an engineer account and sign in                                       |
| POST   | `/auth/login`              | none  | Sign in (sets the session cookie)                                            |
| POST   | `/auth/logout`             | none  | Clear the session cookie                                                     |
| GET    | `/auth/me`                 | user  | Current user                                                                 |
| GET    | `/services`                | user  | List with search, health and environment filters, active incident counts     |
| POST   | `/services`                | user  | Create a service                                                             |
| GET    | `/services/:id`            | user  | Service details                                                              |
| PATCH  | `/services/:id`            | user  | Update; re-evaluates when thresholds change                                  |
| DELETE | `/services/:id`            | admin | Delete (409 while it has active incidents)                                   |
| GET    | `/services/:id/metrics`    | user  | Bucketed metric history (`range=1h\|6h\|24h`)                                |
| GET    | `/incidents`               | user  | List with status, severity, service, search and pagination                   |
| POST   | `/incidents`               | user  | Report a manual incident                                                     |
| GET    | `/incidents/:id`           | user  | Incident with timeline and current service state                             |
| PATCH  | `/incidents/:id/status`    | user  | Change status (validated transition, optional note, required when resolving) |
| POST   | `/incidents/:id/notes`     | user  | Add a timeline note                                                          |
| GET    | `/dashboard/summary`       | user  | Counts, MTTR, attention list, recent incidents and activity                  |
| GET    | `/dashboard/trends`        | user  | Fleet metric trends (`range=1h\|6h\|24h`)                                    |
| GET    | `/activity`                | user  | Activity log (`entityType`, `limit` up to 100)                               |
| GET    | `/simulation`              | user  | Simulator status and every service's baseline                                |
| PUT    | `/simulation/services/:id` | user  | Apply a simulated profile and record one sample immediately                  |
| PATCH  | `/simulation/simulator`    | admin | Pause or resume the background ticker                                        |

## Setup

**Prerequisites**

- Node.js 20.19 or newer (22 recommended; there is an `.nvmrc`)
- MongoDB 6 or newer: a local install, the Docker Compose file below, or a free MongoDB Atlas cluster

**Install**

```bash
git clone <this repository>
cd cloudpulse
npm install
cp .env.example .env
```

Edit `.env`:

- `MONGODB_URI`: your MongoDB connection string (the default points at a local MongoDB).
- `JWT_SECRET`: replace with a random value of at least 32 characters, for example the output of
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

The server refuses to start if a required variable is missing or invalid, and says which one.

**Seed demo data** (synthetic users, 8 services, 24 hours of metric history, 5 incidents):

```bash
npm run seed
```

The seed script wipes the CloudPulse collections first and refuses to run with `NODE_ENV=production` unless given `--force`.

| Demo account | Email                      | Password         |
| ------------ | -------------------------- | ---------------- |
| Admin        | `admin@cloudpulse.test`    | `Admin@12345`    |
| Engineer     | `engineer@cloudpulse.test` | `Engineer@12345` |

These are synthetic accounts for local demos only. The login page has buttons that fill them in.

## Running the app

**Development** (API on port 4000 with reload, client on port 5173 with hot module replacement):

```bash
npm run dev
```

Open http://localhost:5173.

**Production build** (Express serves the API and the built client on one port):

```bash
npm run build
NODE_ENV=production npm start
```

Open http://localhost:4000. In production the session cookie is `Secure`, so serve it over HTTPS. To try the production build on plain
`http://localhost`, set `COOKIE_SECURE=false`.

**Docker Compose** (MongoDB and the app):

```bash
export JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
docker compose up --build
docker compose exec app node server/dist/scripts/seed.js
```

Open http://localhost:4000.

> **Docker verification status:** the Dockerfile and compose file have **not** been built or run on the development machine (the
> Docker daemon was not available). The same steps the image runs were checked by hand: a production-only install of the server
> workspace, booting `server/dist/server.js` with `NODE_ENV=production`, serving the SPA and `/api/health`, and graceful shutdown
> on SIGTERM. Treat the Docker setup as unverified until you have run it.

**Useful scripts** (from the repository root)

| Script                 | What it does                            |
| ---------------------- | --------------------------------------- |
| `npm run dev`          | API and client in watch mode            |
| `npm run seed`         | Reset and seed demo data                |
| `npm test`             | Server and client test suites           |
| `npm run lint`         | ESLint for both workspaces              |
| `npm run typecheck`    | TypeScript for both workspaces          |
| `npm run format:check` | Prettier check                          |
| `npm run build`        | Compile the server and build the client |

## Testing

```bash
npm test
```

Server tests start an in-memory MongoDB through `mongodb-memory-server` (it downloads a MongoDB binary on first run; to use an
installed `mongod` instead, set `MONGOMS_SYSTEM_BINARY=/path/to/mongod`). Each test file gets its own database, and collections are
cleared before each test.

**Server (Vitest + Supertest), 68 tests**

- Unit: threshold evaluation (exact boundaries, worst level across metrics, outages), the incident state machine, and sample generation with a seeded
  random source.
- Auth: registration with hashing and an httpOnly session, self-registration as admin ignored, duplicate email (409), field-level
  validation errors, case-insensitive login, the same 401 for a wrong password and an unknown email, NoSQL operator injection,
  tampered tokens, tokens for deleted users, logout, and every data route protected.
- Services: create (with a first sample and an activity entry), default thresholds, duplicate names (409), filters and search with
  active incident counts, threshold changes re-evaluating health, 404 and malformed ids (400), admin-only delete blocked by active
  incidents, bucketed metric history.
- Incidents: a breach opening one automated incident, repeated breaches folded in, separate incidents per metric, escalation,
  recovery noted once without auto-resolving, outages, a five-way concurrent race that must produce exactly one incident, the full
  workflow, invalid transitions (409) and missing resolution notes (400), a new incident after resolution, manual incidents and
  notes, filters, search and pagination.
- Errors and platform: unknown routes, malformed JSON (400), oversized bodies (413), security headers, the health check, admin-only
  simulator control, and login rate limiting (429).

**Client (Vitest + Testing Library), 23 tests**: formatters, form validation (registration and service thresholds), status badges,
threshold meter, and the login page (validation messages, demo-account buttons, no request sent for an invalid form).

Latest local run: all 68 server tests and 23 client tests passed, and lint, typecheck, Prettier and the production build were clean.
The GitHub Actions workflow in `.github/workflows/ci.yml` runs the same checks on every push.

## Screenshots

All screenshots are of the running application with seeded demo data.

| Services                                        | Service detail                                         |
| ----------------------------------------------- | ------------------------------------------------------ |
| ![Services list](docs/screenshots/services.jpg) | ![Service detail](docs/screenshots/service-detail.jpg) |

| Incidents                                         | Incident detail                                          |
| ------------------------------------------------- | -------------------------------------------------------- |
| ![Incidents list](docs/screenshots/incidents.jpg) | ![Incident detail](docs/screenshots/incident-detail.jpg) |

| Simulation control panel                             | Sign in                                     |
| ---------------------------------------------------- | ------------------------------------------- |
| ![Simulation panel](docs/screenshots/simulation.jpg) | ![Sign-in page](docs/screenshots/login.jpg) |

**Mobile (390 px wide):** dashboard, incidents and service detail.

![Mobile layouts](docs/screenshots/mobile.jpg)

## Demo walkthrough

This is the flow used to check the app end to end (about three minutes):

1. Sign in with the admin demo account. The dashboard shows 8 services, one warning (`inventory-db`) and one critical
   (`search-api`), with two active incidents.
2. Open **Simulation**, choose `payments-api` (healthy) and apply **CPU spike**. The result panel reports a new incident, for example
   `INC-1006`, and `payments-api` turns critical.
3. Go back to the **Dashboard**: the critical count and active incidents went up, and the incident appears in Recent incidents.
4. Wait for the next simulator tick, or apply the spike again. The incident's **breaching samples** count goes up; no second
   incident is opened.
5. Open the incident. **Acknowledge** it, then move it to **Investigating** with a note.
6. Try to resolve: a banner warns that CPU is still breaching.
7. In **Simulation**, apply **Normal** to `payments-api`. The incident timeline shows "metric recovered", and the service is healthy
   again.
8. **Resolve** the incident. Without a note the form refuses; with a note it succeeds.
9. Reload the page, or sign out and back in. The incident, its timeline and the activity log are all still there because they are
   stored in MongoDB.

## Engineering decisions and trade-offs

- **Simulated metrics, real pipeline.** Integrating a real cloud provider would need credentials and paid resources and would make the
  app hard to review. Instead the simulator produces samples, and everything after `recordSample` is the code a real collector
  would feed. Swapping in a real collector means calling `recordSample` from it.
- **Database-enforced deduplication.** Checking "is there an open incident?" in application code and then inserting has a race window.
  The partial unique index makes the database the final judge, and the duplicate-key error is handled as "fold into the existing
  incident".
- **Optimistic concurrency for status changes.** The update matches on the expected current status
  (`findOneAndUpdate({ _id, status: from })`). If someone else changed it first, the API returns 409 and the client refreshes,
  instead of applying a transition from a state the user never saw.
- **Severity only escalates automatically.** A warning breach opens a medium incident; a critical breach opens or escalates to
  critical. It never downgrades on its own, because a page that was critical five minutes ago still matters.
- **Recovery is noted, not auto-resolved.** Auto-resolving would hide flapping and lose the human explanation. The trade-off is that
  someone must close recovered incidents.
- **Polling instead of WebSockets.** TanStack Query refetches every 5–15 seconds depending on the screen. That is simple, works
  behind any proxy, and is fine for the simulator's 15-second cadence. WebSockets or server-sent events would be the next step for
  many concurrent users.
- **httpOnly cookie instead of a token in localStorage.** JavaScript cannot read the session, which limits the damage from an XSS
  bug. SameSite=Lax plus a JSON-only API protects against CSRF for this single-origin setup.
- **The user is reloaded on every request.** This costs one indexed query per request but means a deleted user or changed role takes
  effect immediately.
- **Zod at the edge.** Every controller validates params, query and body with Zod before touching Mongoose, which also rejects
  operator injection such as `{ "$gt": "" }`.
- **Client-side mirrors.** The client repeats form validation and the allowed-transition table so users get instant feedback; the
  server remains the authority and its messages are shown when they disagree.
- **Metric history is bucketed in MongoDB** with `$dateTrunc` (1-minute, 10-minute or 30-minute buckets), so charts receive at most
  a few dozen points per range instead of thousands of samples.

## Security

- Passwords hashed with bcrypt (12 rounds); hashes are excluded from every query result. Login takes the same time for unknown emails
  (a dummy hash is compared) and returns the same message.
- JWT (HS256) in an httpOnly, SameSite=Lax cookie that is `Secure` in production; the secret must be at least 32 characters.
- helmet security headers including a Content Security Policy; CORS limited to `CLIENT_ORIGIN`; JSON body limit of 100 kB.
- Rate limits: 10 failed auth attempts per 15 minutes per IP, and 600 API requests per minute per IP.
- Role checks on destructive and system-wide actions; registration cannot choose a role.
- Input validated with Zod; regex search input escaped; no raw user input reaches query operators.
- Internal error details are hidden in production responses.
- Configuration comes from environment variables. `.env` is git-ignored; `.env.example` contains placeholders only. All seed data is
  synthetic.

## Bugs found and fixed during development

- **Threshold validator always failed.** The "critical must be above warning" check used `Object.values()` on a Mongoose subdocument,
  which returns Mongoose internals rather than the three metrics. It surfaced when the seed script failed. Fixed by checking the three
  metric keys explicitly.
- **Typed text vanished in the status-change dialog.** Focus stayed on the button that opened the dialog, so the first keystrokes
  went nowhere. Found while running the demo in the browser; the dialog now focuses its first field when it opens.
- **Conflicting Tailwind classes.** Combining a component's default classes with overrides (for example `w-full` and `w-auto`)
  produced unpredictable widths and badge colors. Fixed by merging classes with `tailwind-merge`.
- **Charts spaced time unevenly.** Recharts treated timestamps as categories, so a gap in data was drawn as if no time had passed.
  Switched to a numeric time axis.
- **Slider threshold markers were offset** from the real threshold positions; fixed the marker positioning.
- **Large initial bundle (847 kB).** Lazy-loading routes brought the main chunk down to 387 kB.

## Known limitations

- **Metrics are simulated.** There is no agent or cloud integration.
- **Single instance.** The simulator's ticker runs inside the API process. Running several instances would mean several tickers
  (incidents would still not duplicate, thanks to the unique index, but samples would). A production version would move the
  collector to its own worker or use a leader lock.
- **No real-time push.** Updates appear on the next poll, up to 15 seconds later.
- **No notifications.** Incidents are not sent to email, Slack or a pager.
- **Basic roles.** Only admin and engineer; there are no teams, service ownership permissions or user management screens.
- **No password reset or email verification.**
- **Incident numbers can skip** a value when two incidents race, because the counter is incremented before the insert. Numbers stay
  unique and increasing.
- **Activity log** supports a limit but not pagination.
- **Docker setup is unverified** (see [Running the app](#running-the-app)).
- No end-to-end browser test suite; the full flow was checked by hand in the browser.

## AI development experience

This project was built with AI assistance, and I want to be clear about how.

- **Claude Code (Anthropic)** was used as a pair programmer for most of the implementation: scaffolding the workspaces, writing
  modules and tests, and driving the browser to check the demo flow. I reviewed the design decisions (deduplication strategy, state
  machine, cookie-based auth, simulator design), ran the tests and the app myself, and the bugs listed above were found by running
  the code, not assumed.
- **Code0** was used for the specific tasks listed below.

<!--
  TODO(author): fill this in only after actually using Code0. Do not submit with placeholder text.
  Describe: what Code0 did well, where it was wrong or needed correction, how you verified its output,
  and how it compared with your own approach.
-->

_Code0 experience: to be written after the Code0 tasks below are completed._

## Code0 tasks

<!--
  TODO(author): record 3–5 real Code0 activities. For each: the goal, the prompt you gave, what Code0
  produced, what you changed or rejected and why, how you verified it (tests, manual check), and the
  commit that contains the result. Screenshots of the Code0 panel can go in docs/code0/.
-->

_Pending: this section will list the 3–5 Code0 tasks once they have been carried out._

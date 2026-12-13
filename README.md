# Gearroom

Gearroom is an example application maintained as a test fixture. It is not intended for production use.

## Overview

Gearroom is a small equipment booking service for teams. People sign in, browse the shared equipment
list (projectors, cameras, lab gear), reserve half-hour time slots, and see or cancel their bookings.
Administrators manage the equipment list and users.

- HTTP API under `/api` (JSON) and a server-rendered UI with plain HTML forms
- Fastify 5, TypeScript (strict), SQLite via `better-sqlite3`, `zod` for validation
- Sessions stored in SQLite and referenced by a signed, HTTP-only cookie; passwords hashed with scrypt

## Setup

Requires Node.js 22 or newer.

```sh
npm ci
npm run seed   # optional: creates demo users and equipment in data/app.db
npm run dev    # http://127.0.0.1:3000
```

The seed script creates `admin@example.test` and `member@example.test`. Their password is
`local-dev-password` unless `SEED_PASSWORD` is set. The first account registered on an empty database
becomes an administrator.

### Configuration

All settings come from environment variables (see `.env.example`).

| Variable            | Default                      | Notes                                                    |
| ------------------- | ---------------------------- | -------------------------------------------------------- |
| `PORT`              | `3000`                       |                                                          |
| `HOST`              | `127.0.0.1`                  |                                                          |
| `DATABASE_PATH`     | `data/app.db`                | Created on first start; migrations run automatically     |
| `SESSION_SECRET`    | fake development value       | Must be 32+ random characters when `NODE_ENV=production` |
| `SESSION_TTL_HOURS` | `168`                        |                                                          |
| `LOG_LEVEL`         | `info` (`silent` in tests)   |                                                          |

## Scripts

| Command             | What it does                                          |
| ------------------- | ----------------------------------------------------- |
| `npm run dev`       | Start the server with reload (tsx)                    |
| `npm run build`     | Compile `src` to `dist` with `tsc`                    |
| `npm start`         | Run the compiled server                               |
| `npm test`          | Run the vitest suite once                             |
| `npm run lint`      | ESLint                                                |
| `npm run typecheck` | `tsc --noEmit` over sources, tests and scripts        |
| `npm run seed`      | Insert demo data into an empty database               |
| `scripts/ci.sh`     | Typecheck, lint, test and build; fails on the first error |

## Structure

```
src/
  config.ts            environment parsing
  container.ts         wires repositories and services
  errors.ts            AppError and subclasses mapped to HTTP statuses
  types.ts             shared domain types
  validation.ts        zod schemas and the parse() helper
  db/                  connection setup, migration runner, migrations
  repositories/        SQL access, one class per table
  services/            business rules (auth, bookings, equipment, users)
  http/
    app.ts             Fastify setup
    auth-plugin.ts     session lookup, requireUser/requireAdmin
    errors.ts          JSON and HTML error handling
    routes/            api-*.ts (JSON) and web-*.ts (HTML forms)
  views/               HTML templates (layout, components, pages)
  util/                html escaping, time helpers
public/                static CSS
scripts/               seed script and ci.sh
tests/
  unit/                services, repositories, validation, helpers
  api/                 end-to-end requests through Fastify's inject()
```

## Booking rules

- Slots start and end on 30-minute boundaries, last 30 minutes to 8 hours, and must start in the
  future and within 60 days.
- A booking may not overlap a confirmed booking on the same equipment; back-to-back slots are fine.
- Members hold at most 10 upcoming bookings.
- Owners and admins can cancel a booking until it starts.
- Retiring equipment cancels its upcoming bookings.
- All times are UTC.

## API overview

All routes except register, login and `/healthz` require a session cookie.

| Method and path                         | Access | Purpose                             |
| --------------------------------------- | ------ | ----------------------------------- |
| `POST /api/auth/register`, `/login`, `/logout` | public | Account and session            |
| `GET /api/auth/me`                      | user   | Current user                        |
| `POST /api/auth/password`               | user   | Change password (`currentPassword`, `newPassword`); signs out other sessions |
| `GET /api/equipment`, `/api/equipment/:id` | user | List (filters: `category`, `search`, `status`) and fetch |
| `GET /api/equipment/:id/schedule`       | user   | Upcoming confirmed slots            |
| `POST /api/equipment`, `PUT /api/equipment/:id` | admin | Create and update             |
| `POST /api/equipment/:id/retire`, `/restore` | admin | Change availability            |
| `GET /api/bookings`                     | user   | Own bookings (`scope=upcoming\|all`) |
| `POST /api/bookings`                    | user   | Book a slot                         |
| `GET /api/bookings/:id`, `DELETE /api/bookings/:id` | owner or admin | View and cancel   |
| `GET /api/bookings/all`                 | admin  | Everyone's bookings                 |
| `GET /api/users`, `PATCH /api/users/:id/role` | admin | User management               |

Errors are returned as `{ "error": { "code", "message", "fields?" } }`.

## License

MIT, see `LICENSE`.

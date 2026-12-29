# Decision Log — `feat/initial-schema` (PR #1: Initial Supabase Database Schema & RLS)

## 1. Context & Goal

Implement the initial PostgreSQL schema, domain constraints, Row Level Security (RLS), and synthetic cooperative baseline seed for **Fondo ITPC**, following the mandatory Git & PR workflow in `.opencode/agents/agent-rules.md`.

### Sources read and applied
- `AGENTS.md` and `.opencode/AGENTS.md` (repository conventions and mandatory reading)
- `.opencode/agents/agent-rules.md` (TDD discipline, integer-only COP, defense-in-depth security, Git/PR workflow)
- `.opencode/agents/db-agent.md` (DB conventions, `BIGINT` COP, `NUMERIC(5,2)` rates, RLS matrix)
- `docs/DATABASE_SCHEMA.md` (tables, columns, types, defaults, unique constraints, RLS summary)
- `docs/BUSINESS_RULES.md` (quota schedule, baseline totals, blocked retirement, committee voting, RBAC matrix)
- `docs/FEATURES.md` and `docs/API_ROUTES.md` (server-action workflows, monthly checklist deduplication, vote progress visibility)

### Deliverables
- Branch `feat/initial-schema` created from up-to-date `origin/main` (`main` verified up to date via `git fetch` / `git pull --ff-only`).
- `supabase/migrations/20261229120000_initial_schema.sql` — idempotent, transactional SQL migration.
- `supabase/seed.sql` — idempotent, anonymized baseline seed.

---

## 2. Reasoning

1. **Schema fidelity first:** Every table, column name, type, nullability, default, and explicit `CHECK`/`UNIQUE` from `docs/DATABASE_SCHEMA.md` was mapped 1:1. All monetary columns use `BIGINT` (never floating-point types); `tasa_interes_mensual` uses `NUMERIC(5,2) DEFAULT 3.00`; all primary keys are `UUID` with `gen_random_uuid()`; every table has `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` and snake_case Spanish identifiers.
2. **RLS without recursion:** Policies need to read `perfiles` (`rol`, `socio_id`, `es_comite`) even when querying `perfiles` itself. Querying `perfiles` directly inside `perfiles` policies causes PostgreSQL error `42P17` (infinite recursion). `SECURITY DEFINER` helpers owned by the migration role (which bypasses RLS on Supabase) solve this cleanly.
3. **Least privilege + defense in depth:** Every table enables RLS. `anon` gets no table grants; `authenticated` gets table grants gated strictly by RLS policies. Domain invariants that must never be bypassed (`saldo_a_devolver >= 0`, positive `monto_solicitado`, non-negative `abono_capital`/`pago_intereses`, `UNIQUE (prestamo_id, comite_perfil_id)`) are also enforced by database constraints so they hold even if a Server Action has a bug.
4. **Clear boundary with domain Server Actions:** Complex multi-row workflows (unanimous vote tally, instant denial, disbursement, balance updates on payment, blocked retirement offsetting) belong to Server Actions defined in `docs/API_ROUTES.md` (subsequent PRs). The database migration provides the tables, integrity constraints, and RLS rules those actions rely on.

---

## 3. Decisions Made

### A. RLS helper functions
Created five `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''` functions in `public`:
- `current_socio_id()` — returns `perfiles.socio_id` for `auth.uid()` (name mandated by `docs/DATABASE_SCHEMA.md` §3 and `db-agent.md`).
- `current_user_rol()` — returns `perfiles.rol` for `auth.uid()`.
- `is_admin()` — `true` iff caller profile has `rol = 'ADMIN'`.
- `is_socio()` — `true` iff caller profile has `rol = 'SOCIO'`.
- `is_comite()` — `true` iff caller profile has `es_comite = true`.

Why:
- `SET search_path = ''` with fully schema-qualified objects (`public.perfiles`, `auth.uid()`) prevents `search_path` hijacking attacks on `SECURITY DEFINER` functions.
- `STABLE` lets PostgreSQL cache results within a statement (fewer repeated lookups per row).
- Non-inlined `SECURITY DEFINER` prevents RLS recursion on `perfiles`.
- `REVOKE ALL ... FROM PUBLIC, anon` and `GRANT EXECUTE ... TO authenticated, service_role` ensures unauthenticated callers cannot invoke them.

### B. Policy composition (`ADMIN` + role policies)
PostgreSQL combines permissive policies with `OR`. Each table has a `<table>_admin_all FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())` policy plus targeted `SELECT`/`INSERT` policies for non-admin roles. This keeps each rule readable and guarantees `ADMIN` has full `SELECT`, `INSERT`, `UPDATE`, `DELETE` on all 8 tables.

### C. Preventing privilege escalation via `perfiles`
- Users can `SELECT` only their own `perfiles` row (`id = auth.uid()`), which the client needs to read `rol`/`es_comite`.
- Users **cannot** `UPDATE` or `INSERT` their own `perfiles` row via RLS. Allowing self-`UPDATE` without column privileges (PostgREST does not support column-level RLS policies) would let a user set `rol = 'ADMIN'` or `es_comite = true`.
- Profile creation, `pin_hash` setup/rotation, and `toggleComiteAction` must run through Server Actions using the service role after verifying caller identity/permissions.
- `pin_hash` remains nullable (no `NOT NULL`/`CHECK` forcing non-null for `SOCIO`/`ADMIN`), matching `DATABASE_SCHEMA.md` (`NULL`) and allowing PIN provisioning/rotation flows; `loginWithCedulaAction` enforces the PIN requirement for `ADMIN`/`SOCIO` at login time.

### D. Committee voting and self-vote guard
`aprobaciones_prestamo` policies:
- **`SELECT`:**
  - `ADMIN` sees all votes.
  - Committee members (`is_comite()`) can `SELECT` all votes (per `DATABASE_SCHEMA.md` §3).
  - Loan owners can `SELECT` votes linked to their own `socio_id` (`aprobaciones_prestamo_select_owner`). This supports `BUSINESS_RULES.md` §5 ("View own active loans, loan details & approval vote progress" = Yes for all roles) and `API_ROUTES.md` (`getPrestamoDetalleAction` for owner). It does not widen visibility beyond what committee members can already see, and avoids exposing other members' personal data.
- **`INSERT` (`aprobaciones_prestamo_insert_comite`) requires ALL of:**
  1. `public.is_comite()` — caller must actually be on the committee (prevents a regular `SOCIO`/`USUARIO` from passing their own `perfiles.id` into `comite_perfil_id`).
  2. `comite_perfil_id = auth.uid()` — cannot cast a vote under another person's profile.
  3. `prestamos.socio_id <> current_socio_id()` — **self-vote guard by member ID (`socio_id`)**, matching the spec and protecting member identity even if a person somehow had multiple profiles.
  4. `prestamos.estado = 'PENDIENTE_APROBACION'` — votes only on open requests.
- **Integrity & immutability:**
  - `UNIQUE (prestamo_id, comite_perfil_id)` blocks duplicate votes (`23505`).
  - No non-admin `UPDATE`/`DELETE` policies → once cast, a committee vote cannot be flipped or deleted by the voter.

### E. Committee visibility on `prestamos` and privacy on `socios`
- Committee members (`es_comite = true`) can `SELECT` only loans with `estado = 'PENDIENTE_APROBACION'` (plus their own loans via `prestamos_select_own`), per `DATABASE_SCHEMA.md` and `BUSINESS_RULES.md` ("View full historic loan requests" = No for committee).
- Committee `INSERT` into `aprobaciones_prestamo` works with `prestamos` RLS because the `WITH CHECK` subquery only needs to find non-own `PENDIENTE_APROBACION` loans (which `prestamos_select_comite_pending` exposes). Verified in live PostgreSQL tests.
- Non-admin `SELECT` on `socios` is restricted to `id = current_socio_id()` (own row only), enforcing `BUSINESS_RULES.md` ("View other members' private personal details: No"). Committee UIs needing borrower display info for pending votes can receive minimal fields from Server Actions rather than direct RLS access to full personal records.
- Non-admins cannot `UPDATE` `prestamos`. Status transitions triggered by committee votes (instant denial / unanimous approval in `votarPrestamoAction`) must be executed by the Server Action after verifying the caller's committee eligibility (using service-role client for the status update, per `API_ROUTES.md` and `agent-rules.md` defense-in-depth).

### F. Borrower loan requests (`USUARIO` and `SOCIO`)
- `SELECT` own loans (`socio_id = current_socio_id()`) and `SELECT` own loan payments via `EXISTS` on owned `prestamos` rows.
- `INSERT` into `prestamos` allowed only when:
  - `socio_id = current_socio_id()`
  - `estado = 'PENDIENTE_APROBACION'`
  - `saldo_capital = 0`
- Adding `saldo_capital = 0` to `WITH CHECK` prevents a borrower from inserting a pending request pre-populated with a fake remaining principal balance.
- **`DEFAULT 0` added to `prestamos.saldo_capital`:** `DATABASE_SCHEMA.md` specifies `NOT NULL CHECK (saldo_capital >= 0)` without a default. However, `API_ROUTES.md` sets `saldo_capital = monto_solicitado` only at disbursement, while `solicitarPrestamoAction` creates requests with `estado = 'PENDIENTE_APROBACION'`. Without `DEFAULT 0`, omitting `saldo_capital` on insert would fail with a `NOT NULL` error. Defaulting to `0` matches the business lifecycle and is documented here as an intentional addition.

### G. Domain `CHECK` constraints and indexes
- Enumerated `TEXT` columns use `CHECK (... IN (...))` rather than PostgreSQL `ENUM` types so adding future statuses is a simple migration rather than `ALTER TYPE ... ADD VALUE` constraints.
- Monetary integrity:
  - `prestamos.monto_solicitado > 0`, `prestamos.saldo_capital >= 0`, `prestamos.tasa_interes_mensual >= 0` (allows `0.00` for special interest-free agreements; `NUMERIC(5,2)` allows up to `999.99`% monthly).
  - `aportes.monto > 0` (contributions are positive integer pesos).
  - `pagos_prestamo.abono_capital >= 0` and `pago_intereses >= 0` (exact spec checks).
  - `fondo_reserva.monto` intentionally has no `> 0` check because `'AJUSTE'` movements may be negative corrections.
  - `historial_novedades_socios.saldo_a_devolver >= 0` enforces the blocked-retirement rule at the database level as defense in depth (the Server Action still blocks with a Spanish error message first).
- `socios.estado IN ('ACTIVO', 'RETIRADO')`, non-blank `identificacion`, and `fecha_retiro >= fecha_ingreso` (when set). `fecha_retiro` is not forced non-null on `RETIRADO` so admin edits are flexible, and `pin_hash` coupling is left to app logic.
- **Partial unique index `aportes_mensual_unico_idx`** on `(socio_id, anio, mes) WHERE tipo = 'MENSUAL'`:
  - Implements `API_ROUTES.md` requirement to prevent duplicate monthly entries for the same `socio_id + anio + mes` in the 1-click checklist.
  - Scoped with `WHERE tipo = 'MENSUAL'` so multiple `'IGUALACION'` or `'LIQUIDACION'` rows in the same month are never wrongly rejected.
- Supporting non-PK indexes added on FK and filter columns (`socio_id`, `prestamo_id`, `estado`, `anio`, `comite_perfil_id`) to keep RLS `EXISTS` subqueries and dashboard queries fast.

### H. Foreign-key delete behavior
- Kept spec-exact `ON DELETE CASCADE` (`perfiles.id` → `auth.users`, `aprobaciones_prestamo.prestamo_id` → `prestamos`) and `ON DELETE SET NULL` (`perfiles.socio_id` → `socios`).
- Left default `NO ACTION` on audit/financial relationships (`aportes.socio_id`, `prestamos.socio_id`, `pagos_prestamo.prestamo_id`, `historial_novedades_socios.socio_id`, `aprobaciones_prestamo.comite_perfil_id`, `fondo_reserva.socio_id`) so historical financial and audit records cannot be silently wiped by deleting a person or loan.

### I. Cooperative summary totals (`getResumenCooperativaAction` vs SQL view)
`DATABASE_SCHEMA.md` §3 mentions "aggregated cooperative summary views" without defining a view name or column formulas, while `API_ROUTES.md` defines `getResumenCooperativaAction()`.
We intentionally **did not** create a speculative SQL summary view:
- In PostgreSQL, views run with `security_invoker = false` (owner privileges) by default, silently bypassing RLS on underlying tables. Conversely, `security_invoker = true` would apply `aportes_select_own_socio` and compute **wrong (partial) totals** for a `SOCIO` because they can only see their own `aportes` rows.
- Instead, `SOCIO` gets direct read-only `SELECT` on `fondo_reserva` via `is_socio()` (`USUARIO` is denied), and `getResumenCooperativaAction()` computes global totals (accumulated contributions, active portfolio, yields, reserve, cash) via service role and returns **only aggregate numbers** to `SOCIO`/`ADMIN` (never `USUARIO`).

### J. Idempotency strategy
- Wrapped entire migration in `BEGIN; ... COMMIT;`.
- `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` (naturally idempotent), and `DROP POLICY IF EXISTS` immediately before every `CREATE POLICY` (PostgreSQL has no `CREATE POLICY IF NOT EXISTS`).
- `GRANT`/`REVOKE` and `DO $$ ... FOREACH ... $$` for table RLS/grants are re-runnable without errors.

### K. Seed structure (`supabase/seed.sql`)
- **No real PII:** Names are `Socio Demo 01`–`12` / `Usuario Externo Demo`; emails use reserved `.local` domain (`@demo.cooperativa-itpc.local`); cédulas are synthetic numeric strings (`1000000001`–`1000000012`, external `1000000099` — numeric so numeric cédula validation in login actions won't reject them); phones are sequential placeholders (`3000000001`–`3000000012`).
- **Auth compatibility:** Inserts matching rows into `auth.users` (standard Supabase GoTrue columns, including explicit empty token strings for compatibility across Supabase Auth versions) and `perfiles` with `perfiles.id = auth.users.id`. Passwords use `pgcrypto` bcrypt (`crypt('1234', gen_salt('bf'))`), and `perfiles.pin_hash` uses bcrypt hashes — verified with `pin_hash = crypt('1234', pin_hash)`. Demo PIN `1234` is documented for local development only. External `USUARIO` has `pin_hash = NULL` (cédula-only login).
- **Exact baseline math (verified):**
  - 12 active socios (`Socio 01` is `ADMIN` + `es_comite = true`; `Socios 02–03` are `SOCIO` + `es_comite = true`; `Socios 04–12` are `SOCIO` with `es_comite = false`). Making `Socio 01` the `ADMIN` keeps active member count at exactly **12** instead of inflating it with a 13th active member.
  - Monthly `MENSUAL` quotas generated via `generate_series` from `2013-01` to `2026-12` (`168` payments per member): 24×50.000 + 24×60.000 + 36×70.000 + 60×100.000 + 24×150.000 = **$14.760.000 COP per socio**, **$177.120.000 COP total**, **$2.016** `aportes` rows.
  - `fondo_reserva`: 12 `'APORTE'` rows of `$200.000 COP` (`$2.400.000 COP` total), one per active socio (`anio = 2026`).
  - `historial_novedades_socios`: baseline `'INGRESO'` rows on `2013-01-01` for the 12 founding members with `monto_igualacion_esperado = NULL` and `modalidad_pago = NULL` (founding members start from zero in 2013, so no equalization debt applies — equalization applies to *later* entries matching the current accumulated value).
  - One synthetic `'PENDIENTE_APROBACION'` loan (`$1.000.000 COP`, `saldo_capital = 0`, `tasa_interes_mensual = 3.00`) from the external `USUARIO` so committee voting can be tested immediately without affecting active portfolio or contribution totals.
- **Seed idempotency:** Deterministic UUIDs (`a100...` for `auth.users`/`perfiles`, `b100...` for `socios`, `c100...` for `historial`, `d100...` for `fondo_reserva`, `e100...` for sample loan) combined with `ON CONFLICT DO NOTHING` (no target, so it works across all unique constraints including partial indexes) guarantee re-running `seed.sql` never duplicates rows or inflates reserve/historical totals.
- Seed runs inside a transaction with `SET LOCAL search_path = public, extensions;` (resolves `crypt`/`gen_salt` whether `pgcrypto` is installed in `public` or Supabase's `extensions` schema) and `ON COMMIT DROP` temp mapping table. RLS stays enabled (executed as `postgres`/superuser which bypasses RLS).

---

## 4. Edge Cases Considered

| Edge case | How it is handled |
| :--- | :--- |
| User escalates own `rol` to `ADMIN` or `es_comite` to `true` | No self-`UPDATE`/`INSERT` policy on `perfiles`; tested (0 rows affected). |
| Non-committee member inserts a vote using their own `perfiles.id` | `is_comite()` required in `WITH CHECK`; tested (`42501`). |
| Committee member votes on behalf of another committee member | `comite_perfil_id = auth.uid()` required; tested (`42501`). |
| Committee member votes on own loan request (self-vote) | `pr.socio_id <> current_socio_id()` (NULL-safe since `socio_id` is `NOT NULL` and `<>` with NULL `current_socio_id()` evaluates to not-true); tested (`42501`). |
| Committee member tries to vote twice or change vote later | `UNIQUE (prestamo_id, comite_perfil_id)` (`23505`) and no `UPDATE`/`DELETE` policies for non-admins. |
| Committee member tries to vote on an already `ACTIVO`/`RECHAZADO` loan or view full loan history | `prestamos_select_comite_pending` restricts committee `SELECT` to `PENDIENTE_APROBACION`, and vote `WITH CHECK` also requires `estado = 'PENDIENTE_APROBACION'`; both tested. |
| External borrower (`USUARIO`) reads reserve fund, `aportes`, or other members' data | `is_socio()` gates `aportes`/`fondo_reserva`/`historial` (not `current_socio_id() IS NOT NULL`, since `USUARIO` also has a `socio_id`!). Tested. |
| Borrower submits loan with `estado = 'ACTIVO'` or pre-filled `saldo_capital` | `prestamos_insert_own_pending WITH CHECK` requires `PENDIENTE_APROBACION` and `saldo_capital = 0`; tested (`42501`). |
| Borrower sees payments of someone else's loan | `pagos_prestamo_select_own` checks parent loan `socio_id = current_socio_id()`. |
| Blocked retirement (`saldo_a_devolver < 0`) | Enforced in Server Action (Spanish message) + DB `CHECK (saldo_a_devolver >= 0)`; tested (`23514`). |
| Duplicate monthly quota vs. multiple equalization installments | Partial unique index `WHERE tipo = 'MENSUAL'` blocks duplicate monthly quotas (`23505`) while allowing multiple `IGUALACION` rows in the same month; tested. |
| Re-running migration or seed on an existing database | Verified by executing both scripts twice consecutively against PostgreSQL 17 with zero errors and unchanged baseline sums/counts. |
| RLS helper recursion / `search_path` attacks | `SECURITY DEFINER` + `SET search_path = ''` + schema-qualified names; tested under `SET LOCAL ROLE authenticated`. |
| Unauthenticated (`anon`) direct table access | `REVOKE ALL ... FROM anon` + no permissive `anon` policies; tested (`42501`). |

---

## 5. Verification & Tests

### Why no Vitest unit test files in this PR
`agent-rules.md` mandates Vitest TDD for **business logic, calculations, and Server Actions**. PR #1 delivers SQL DDL, RLS policies, and seed data only; `package.json` currently has no `test` script or Vitest dependency, and adding testing dependencies is outside PR #1 scope (and discouraged by `agent-rules.md` "No Unapproved Dependencies" without need). Instead, we verified the SQL and RLS behavior directly against a real PostgreSQL engine.

### SQL verification performed (outside repository, in OS temp dir)
1. **Parser check (`pglast` / `libpg_query`, PostgreSQL grammar):**
   - Migration parsed cleanly (77 statements).
   - `supabase/seed.sql` parsed cleanly (13 statements).
2. **Live PostgreSQL 17.7 execution (embedded PostgreSQL in temp directory, with minimal Supabase shim for `auth.users`, `auth.uid()`, and `anon`/`authenticated`/`service_role` roles):**
   - **49/49 runtime assertions passed**, covering:
     - Migration executed **twice** consecutively without error (idempotency).
     - Seed executed **twice** consecutively without error or duplication (idempotency).
     - RLS enabled on all 8 tables.
     - Baseline checks: 12 active socios (+1 external usuario), 14.760.000 COP per socio / 177.120.000 COP total `aportes`, 2.400.000 COP `fondo_reserva`, 12 bcrypt PIN hashes verified via `crypt('1234', pin_hash)`.
     - **USUARIO:** own `socios`/`perfiles`/`prestamos` only; blocked from `aportes`/`fondo_reserva`/`historial`; can insert own `PENDIENTE_APROBACION` loan (defaults `saldo_capital = 0`, `tasa_interes_mensual = 3.00`); blocked from inserting `ACTIVO` loans, other members' loans, non-zero `saldo_capital`, updating loan status, and escalating `perfiles.rol`.
     - **SOCIO (non-committee):** own `socios`/`aportes`/`historial` only; reads `fondo_reserva`; cannot see others' pending loans; blocked from voting and inserting `aportes`.
     - **Committee (`es_comite = true`):** reads `PENDIENTE_APROBACION` loans; cannot read non-pending other loans; can vote on others' pending loans; blocked from duplicate votes (`23505`), spoofing `comite_perfil_id`, updating votes, voting on non-pending loans, and **self-voting (`42501`)**; another committee member *can* vote on that member's request.
     - **Vote progress:** borrower can see votes on own loan but not others'.
     - **ADMIN:** full cross-table `SELECT`/`INSERT`/`UPDATE`, override `prestamos` fields (`estado`, `motivo_excepcion`, `tasa_interes_mensual = 1.50`), toggle `es_comite`, record `pagos_prestamo`, update `aportes`; non-admin blocked from inserting `pagos_prestamo`.
     - **Constraints:** negative `saldo_a_devolver` (`23514`), out-of-range `NUMERIC(5,2)` rate (`22003`), invalid `estado` (`23514`), `mes = 13` (`23514`), duplicate `MENSUAL` aporte (`23505`) while multiple `IGUALACION` rows succeed, `anon` blocked from `socios` (`42501`).

### Project checks (run before committing — all passed)
- `npx tsc --noEmit` → exit code `0`
- `npm test --if-present` → exit code `0` (no `test` script defined yet → no-op)
- `npm run build` → exit code `0` (Next.js `16.5.3` production build succeeded)
- `npm run lint` → exit code `0` (ESLint clean)

---

## 6. Manual Steps After Merge

1. Apply the migration to the target Supabase project via **Supabase SQL Editor** (paste `supabase/migrations/20261229120000_initial_schema.sql`) or Supabase CLI (`supabase link` + `supabase db push`).
2. Optionally run `supabase/seed.sql` in **development/staging only** (`supabase db reset` locally or SQL Editor) to load the synthetic 12-member baseline. **Do not load demo PIN `1234` seed users into production.**
3. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` (server-only) in environment variables before implementing Server Actions.

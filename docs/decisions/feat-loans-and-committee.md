# Decision Log — `feat/loans-and-committee` (PR #5: Loans, Committee Voting, Treasurer Override & Payment Registration)

## 1. Context & Goal

Implement the cooperative loan lifecycle on top of merged `main` (`7bc4c2f`, PR #4 contributions/dashboard): member/external loan request, committee voting with non-vacuous unanimity, `ADMIN` override of rejected requests, loan disbursement, payment registration with automatic cancellation, and manual delinquency marking. Deliver strict Red → Green → Refactor TDD, 100% Spanish UI/action messages, integer-only COP math, mobile-first UI, and defense-in-depth RBAC (route + Server Action + DB/RLS/service-role boundary).

Deliverables (Cycle 1 backend):
- Pure domain helpers in `src/lib/calculations.ts`: `calcularProgresoVotos`, `prepararDesembolsoPrestamo`, `marcarPrestamoEnMora` (plus exported `ProgresoVotosComite`, `DatosPrestamoParaDesembolso`, `ResultadoPreparacionDesembolso`).
- Zod schema `crearPrestamoRequestSchema` (`src/lib/validations/prestamos.ts`) exported via `src/lib/validations/index.ts`.
- Pure loan UI-safe types/formatting: `src/lib/prestamos/tipos.ts`, `src/lib/prestamos/formato.ts`.
- Server Actions in `src/app/actions/prestamos.ts` (only async functions + `export type` re-exports):
  - `createLoanRequestAction` / `solicitarPrestamoAction`
  - `castCommitteeVoteAction` / `votarPrestamoAction`
  - `overrideRejectedLoanAction` / `overridePrestamoRechazadoAction`
  - `disburseLoanAction`
  - `registerLoanPaymentAction`
  - `marcarPrestamoEnMoraAction`
  - `buscarPersonaPorCedulaAction`
  - `crearYDesembolsarPrestamoAction`
  - `getMisPrestamosAction`
  - `getPrestamoDetalleAction`
  - `getVotosPendientesAction`
  - `getHistoricoSolicitudesAction`

Cycle 2 (UI) follows the same TDD discipline and is tracked in this same feature branch/PR.

### Sources read and applied
- `AGENTS.md`, `.opencode/agents/agent-rules.md`, `.opencode/agents/ui-agent.md`, `.opencode/agents/domain-agent.md` (TDD, Spanish UI/errors, no `any`, no new deps, no code comments, Conventional Commits, decision log before first commit, PR workflow).
- `docs/BUSINESS_RULES.md` §5 (RBAC): `SOCIO`/`USUARIO` can request loans; `SOCIO` with `es_comite = true` votes; `ADMIN` with `es_comite = true` votes and also has override/disbursement/payment/admin powers.
- `docs/API_ROUTES.md` §2 (loan/vote action surface) — reconciled where it conflicted with `BUSINESS_RULES.md` + `navigation.ts`.
- `docs/FEATURES.md`, `docs/DATABASE_SCHEMA.md`, `supabase/migrations/20261229120000_initial_schema.sql`, `supabase/seed.sql`.
- Existing patterns: `src/app/actions/aportes.ts`, `src/lib/aportes/*`, `src/lib/auth/session.ts`, `src/lib/auth/navigation.ts`, `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, `src/lib/calculations.ts`, `src/lib/validations/*`.

## 2. Reasoning

1. **RBAC reconciliation (`puedeVotarPrestamo`)**: `API_ROUTES.md` states committee voting for `es_comite` or `ADMIN`, but `BUSINESS_RULES.md` §5 and `obtenerSeccionesPorRol`/`puedeVotarPrestamo` in `src/lib/auth/navigation.ts` require committee membership (`(rol === "ADMIN" || rol === "SOCIO") && esComite`). Actions follow the stricter, already-shipped rule: `ADMIN` without `es_comite` cannot vote and cannot access `getVotosPendientesAction`; they can still use admin override/disbursement/payment/history actions.

2. **Service role boundary (RLS-aware)**: SSR session client (`createServerSupabaseClient`) is used for self-scoped reads/writes that RLS already supports (`getMisPrestamosAction` own rows). `createAdminSupabaseClient()` (sync, throws when `SUPABASE_SERVICE_ROLE_KEY` is missing) is used only after session + role + domain checks for operations blocked by RLS for non-admin committee actors (reading all eligible committee members/profiles/socios for quorum, cross-member loan/history reads, admin updates on `prestamos`, vote fan-in state). Calls are wrapped in `try/catch` to return Spanish `{ ok: false, error }` results instead of crashing.

3. **Non-vacuous unanimity and vote rules**: `evaluarVotoComite` (existing pure domain) is reused. Order: loan must be `PENDIENTE_APROBACION`; voter must be active committee member; self-vote rejected (`"Un miembro del comité no puede votar sobre su propia solicitud de préstamo."`); duplicate rejected (`"Este miembro del comité ya registró su voto para esta solicitud de préstamo."`); any `RECHAZADO` makes loan `RECHAZADO`; `APROBADO` only when all eligible non-applicant active committee members have approved (non-vacuous). Action also guards duplicate with DB unique `aprobaciones_prestamo (prestamo_id, comite_perfil_id)` (`23505` → Spanish conflict message) and applies final state with CAS update `.eq("estado", "PENDIENTE_APROBACION")`.

4. **Request/disbursement/override state machine**:
   - Request creates `prestamos` row in `PENDIENTE_APROBACION` with `saldo_capital: 0`, `fecha_desembolso: null`. Non-`ADMIN` requests are forced to own `sesion.socioId` and default rate `3`; admin can target `socio_id`/`identificacion`/self and set editable rate. Target must be an active socio (`SOCIO` or active external borrower record with `estado === "ACTIVO"`); retired targets rejected.
   - Override is `ADMIN`-only, requires existing `RECHAZADO` and CAS update `RECHAZADO -> APROBADO`; optional `motivoExcepcion` validated by `overridePrestamoSchema` (max 1000).
   - Disbursement is `ADMIN`-only, CAS `APROBADO -> ACTIVO`, uses `prepararDesembolsoPrestamo` which validates monto (>0, safe integer), rate (`tasaABasisPoints`, max 999.99%), and calendar date (`AAAA-MM-DD`, 1900–2100, UTC roundtrip). Default disbursement date is Colombia current date (`obtenerFechaHoyColombia`, UTC-5). It sets `saldo_capital = monto_solicitado` and numeric `tasa_interes_mensual`.

5. **Payments and delinquency**: `aplicarPagoPrestamo` (pure domain) enforces payment only for `ACTIVO`/`EN_MORA`, rejects all-zero payments, rejects overpayment (`"El abono a capital no puede superar el saldo de capital pendiente del préstamo."`), and returns `CANCELADO` only when `saldo_capital` reaches 0 (an `EN_MORA` loan can be paid off to `CANCELADO`). `registerLoanPaymentAction` validates with `registrarPagoPrestamoSchema`, inserts `pagos_prestamo` first (default `fecha_pago` = Colombia today), then updates `prestamos.saldo_capital/estado`; if insert fails it returns Spanish error without mutating balance. `marcarPrestamoEnMoraAction` is `ADMIN`-only and CAS-updates `ACTIVO -> EN_MORA`.

6. **Direct-create/disburse admin path**: `crearYDesembolsarPrestamoAction` supports treasurer direct loans (PRD). It resolves by cédula; blocks `RETIRADO`; for a new person requires `nombre_completo`, inserts `socios` as external borrower record (`es_socio_activo: false`, `estado: "ACTIVO"`), and ensures a `perfiles` auth/access row exists. If no profile exists it creates a Supabase Auth user with `email = prestatario${identificacion}@usuarios.cooperativa-itpc.local` (`email_confirm: true`) and inserts `perfiles` (`rol: "USUARIO"`, `pin_hash: null`, `es_comite: false`, `socio_id` linked). On profile insert failure it deletes the just-created auth user; on access provisioning failure it deletes a newly inserted `socios` row. For `prestamo_id` it verifies ownership and `APROBADO` before disbursing and keeps the loan's existing `monto_solicitado` as capital.

7. **Integer-only COP and rate math**: All money values are validated/normalized as safe integers (`aEnteroCOP` accepts integer number or integer string from PostgREST bigint/numeric serialization). Interest uses `BigInt` half-up per month (`calcularInteresMensual`, no `0n` literals; ES2017 target). `tasa_interes_mensual` is stored as numeric(5,2) / number in domain and formatted from number-or-string via basis-point math (`formatearTasaInteres`).

8. **Query shapes / privacy**: `getMisPrestamosAction` returns own loans with pagos and vote progress (committee total from admin client, fallback empty on count failure) and computes no sensitive cross-member identifiers. `getVotosPendientesAction` excludes own loan and already-voted loans, returns flat `VotoPendienteItem` with `nombre_solicitante` and `progreso_votos` but no applicant identification for committee privacy. `getHistoricoSolicitudesAction` is `ADMIN`-only and may include identification/telefono/pagos/progreso for treasury management. `getPrestamoDetalleAction` allows owner, `ADMIN`, or eligible committee voter only while pending.

9. **No new dependencies / Next constraints**: No packages added. `"use server"` module exports only async functions and `export type`. Pure helpers contain no `Date.now()`/locale-sensitive runtime behavior except explicit server-passed/Colombia-formatted date helpers; UI date values will be passed from server pages in Cycle 2. `revalidatePath` is called for `/admin`, `/socio`, `/comite`, `/usuario` after mutations.

## 3. Edge Cases & Tests (TDD Evidence)

### Cycle 1 — Domain, validation, formato, Server Actions
- **Red (recorded before implementation):** `npx vitest run src/lib/calculations-prestamos.test.ts src/lib/validations/prestamos.test.ts src/lib/prestamos/formato.test.ts src/app/actions/prestamos.test.ts`
  - Result: **23 failed tests** and **2 failed test-file imports**; **11 tests passed** (existing schema cases still green).
  - Failures were the expected missing implementation/imports: `calcularProgresoVotos`/`prepararDesembolsoPrestamo`/`marcarPrestamoEnMora` undefined (18), `crearPrestamoRequestSchema` undefined (5), missing `src/app/actions/prestamos` module import, missing `src/lib/prestamos/formato` module import.
  - Log: `$env:TEMP\pr5-cycle1-red.log`.
- **Post-Red test corrections (test-only, before Green):** aligned `SesionUsuario` mock with real shape (`nombreCompleto`, `socioId: string`); corrected `getVotosPendientesAction` expected `total_elegibles` to `3` for a pending loan where the applicant is not committee-eligible (Admin01, Socio 02, Socio 03 remain eligible).
- **Green:** implemented domain/helpers/schema/types/formato/actions. Targeted run: `4 files, 103 tests passed`.
- **Refactor:** removed unused `fallo<T>` generic and a redundant self-filter in `getMisPrestamosAction`; removed an unused type import flagged by lint.
- **Verification after Green/Refactor:** `npx tsc --noEmit` exit 0; `npm test` exit 0 (**25 files, 385 tests passed**); `npm run lint` exit 0 (0 errors, 0 warnings).

**Covered scenarios (Cycle 1):**
- `calcularProgresoVotos`: non-vacuous zero-eligible case, missing-vote pending state, all-approved, any-rejected, self-vote exclusion, inactive committee exclusion, duplicate vote dedupe.
- `prepararDesembolsoPrestamo`: rejects non-`APROBADO`, rejects zero/unsafe monto, rejects invalid rate/date, accepts valid disbursement and normalizes rate/fecha.
- `marcarPrestamoEnMora`: only `ACTIVO -> EN_MORA`; rejects other states.
- `crearPrestamoRequestSchema`: valid payload, empty amount/rate defaults, invalid id/cedula, missing motive.
- Formato: estado labels/classes, tasa formatting (`3`, `"2.5"`, `0`), Colombia date UTC-5 boundaries, periodo formatting.
- Actions RBAC: unauthenticated/role-blocked paths for request/vote/override/disburse/payment/mark-mora/person lookup/history.
- Request: non-admin cannot create for another socio or custom rate; admin can create for active socio; rejects retired/non-active target.
- Committee vote: rejects non-committee admin, self-vote, duplicate vote (`23505`), ineligible committee member; records approval/rejection; finalizes `APROBADO` only on unanimous quorum; finalizes `RECHAZADO` on any rejection; CAS pending-state update.
- Override: admin-only, only `RECHAZADO -> APROBADO`, CAS conflict handled.
- Disbursement: admin-only, only `APROBADO -> ACTIVO`, validates date/rate, CAS conflict handled.
- Payments: admin-only, rejects zero/overpayment/non-active states via domain validation; inserts payment then updates balance; marks `CANCELADO` at zero balance; does not mutate balance when payment insert fails.
- Mark delinquent: admin-only, only `ACTIVO -> EN_MORA`.
- Person lookup: admin-only, cedula validation, returns found/not-found shape.
- Direct create/disburse: validates payload/auth; rejects retired socio; creates new external socio + auth user/profile when missing; cleans up auth user/profile/socio on provisioning failure; disburses existing `APROBADO` loan; inserts and disburses new direct loan.
- Queries: own-loans detail/progress mapping; detail visibility (owner/admin/eligible committee pending only); pending votes exclude own/already-voted; history admin-only with estado filter validation.

### Cycle 2 - UI flows, components, dashboard wiring
- **Red:** added src/lib/prestamos/flujos-prestamos.test.ts (confirm/cancel, Zod-before-confirm, Spanish network fallback, committee vote/override/desembolso/pago/mora flows, state filter). Updated src/components/layout/panel-dashboard.test.ts and src/app/(panel)/role-pages.test.ts to mock @/app/actions/prestamos and assert role-scoped loan fetch/render behavior (USUARIO only own loans; SOCIO/COMITE own loans; COMITE pending votes; ADMIN history; no admin/comite-only fetches on non-admin pages).
- **Green:** implemented src/lib/prestamos/flujos-prestamos.ts (pure orchestrators with injected confirm/action callbacks, client Zod validation, Spanish error mapping). Added loan UI components: formulario-solicitud-prestamo.tsx, seccion-mis-prestamos.tsx (detail/history + admin payment/mora actions), seccion-votos-pendientes.tsx, seccion-historico-solicitudes.tsx (filter/disburse/override), formulario-crear-desembolsar-prestamo.tsx (cedula lookup/autofill + direct create/disburse). Extended PanelDashboard with loan sections (IDs prestamos, solicitar-prestamo, votos-pendientes, crear-prestamo, historico-solicitudes) rendered once per role; wired role pages to fetch getMisPrestamosAction for all roles, getVotosPendientesAction only for committee-eligible users, and getHistoricoSolicitudesAction only for ADMIN, passing server-computed fechaHoyInicial/periodoInicial (no Date.now()/new Date() in client render).
- **Verification:** targeted UI tests green (role-pages.test.ts, panel-dashboard.test.ts, flujos-prestamos.test.ts); full suite/typegen/tsc/lint/build and CI-equivalent build recorded in the final verification run for this branch.

## 4. Manual Verification Steps (after Supabase migrations + seed)

### Demo accounts
| Profile | Cédula | PIN | Expected landing |
| :--- | :--- | :--- | :--- |
| Admin / Treasurer (committee) | `1000000001` | `1234` | `/admin` |
| Committee socio | `1000000002` / `1000000003` | `1234` | `/comite` |
| Regular socio (non-committee) | `1000000004` | `1234` | `/socio` |
| External borrower (USUARIO) | `1000000099` | cédula-only login (no PIN) | `/usuario` |

### Scenario A — Loan request (SOCIO/USUARIO)
1. Log in as `1000000004` (`/socio`) and submit "Solicitar Nuevo Préstamo" with a valid monto/motivo.
2. Confirm success message and new row appears in "Mis Préstamos Activos" as `PENDIENTE_APROBACION` with progress `0/N`.
3. Log in as `1000000099` (`/usuario`) and submit a request; confirm it is created for that own user and no admin-only sections appear.

### Scenario B — Committee voting (unanimity / rejection / self-vote)
1. Log in as `1000000002` (`/comite`), open pending votes; confirm own loan is not votable by that same member.
2. Vote `APROBADO` as committee member 02, then 03, then admin/committee 01 as applicable; confirm status becomes `APROBADO` only after the last required eligible vote.
3. Create another request and cast one `RECHAZADO`; confirm status becomes `RECHAZADO` immediately.
4. Attempt duplicate vote on same request; confirm Spanish duplicate-vote error.

### Scenario C — Admin override and disbursement
1. As admin `1000000001`, open a `RECHAZADO` request and run "Autorizar excepción" with confirmation; confirm it becomes `APROBADO`.
2. Disburse an `APROBADO` loan with editable rate/date; confirm `ACTIVO`, saldo initialized to monto, tasa/date saved.

### Scenario D — Payments and cancellation / mora
1. Register an interest-only or partial capital payment on an `ACTIVO` loan; confirm saldo decreases and estado remains `ACTIVO` (or `EN_MORA` if already morose).
2. Attempt overpayment; confirm Spanish overpayment error and no balance mutation.
3. Pay remaining capital exactly; confirm estado becomes `CANCELADO`.
4. Mark an `ACTIVO` loan as `EN_MORA`; confirm badge/status updates.

### Scenario E — Admin direct loan / cedula lookup
1. In admin create-loan flow, enter an existing cédula; confirm auto-fill identity.
2. Enter a new cédula + required name; confirm direct create/disburse works and creates external prestatario access/profile only when needed.
3. Confirm no raw server errors leak to UI on validation/auth conflicts.

## 5. Security / Integrity Notes
- No Supabase service-role key is exposed to client components; admin client is server-only and lazy.
- All state transitions that matter are guarded in domain helpers and rechecked with CAS DB updates where applicable.
- Duplicate votes are blocked by app check and DB unique constraint handling.
- Money arithmetic is integer-only COP; rate uses bounded decimal (basis points) and BigInt interest rounding.
- No secrets, no `any`, no new dependencies, no code comments added for this feature.

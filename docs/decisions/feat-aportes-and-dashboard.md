# Decision Log — `feat/aportes-and-dashboard` (PR #4: Contributions, 1-Click Monthly Checklist & Cooperative Dashboard)

## 1. Context & Goal

Implement member contributions (`aportes`), the reserve fund (`fondo_reserva`), and the role-gated cooperative summary dashboard on top of the merged authentication shell (`feat/auth-and-shell`, PR #3). Deliver strict Red → Green → Refactor TDD, 100% Spanish UI and error messages, integer-only COP math, mobile-first tables/layouts, and defense-in-depth RBAC (route + Server Action + Supabase RLS).

Specifically:
- `ADMIN`-only writes for monthly quotas (`MENSUAL`, 1-click checklist and batch registration), individual contributions (`MENSUAL`, `IGUALACION`, `LIQUIDACION`), and reserve movements (`APORTE`, `USO`, `AJUSTE`), always behind explicit confirmation dialogs and Zod validation.
- Duplicate `MENSUAL` prevention per `(socio_id, anio, mes)` enforced both by pre-check planning and the database partial unique index (`23505`).
- `SOCIO` (including `SOCIO` with `es_comite = true` on `/comite`) and `ADMIN` read-only views of:
  - Personal contribution history and personal accumulated total (`getMisAportesAction`).
  - Five cooperative KPI cards: `Total de Aportes`, `Cartera Activa`, `Intereses Cobrados`, `Fondo de Reserva`, `Efectivo Disponible` (`getResumenCooperativaAction`).
- `USUARIO` (external borrower) never fetches, sees, or can call contribution/reserve/summary data.
- Canonical anchor IDs (`aportes`, `resumen-cooperativa`, `aportes-mensuales`, and existing loan/novedad IDs) appear **at most once** per rendered page so sidebar links and `getByRole`/`getByText` queries never hit duplicate targets.

### Sources read and applied
- `AGENTS.md`, `.opencode/AGENTS.md`, `.opencode/agents/agent-rules.md` (mandatory TDD, strict TypeScript without `any`, integer COP only, 100% Spanish UI/errors, no service-role secrets in client code, defense in depth, decision log before commits, small Conventional Commits, PR workflow).
- `docs/BUSINESS_RULES.md`:
  - §1 currency format `$14.760.000` and integer-only math.
  - §2 historical monthly quotas (2013–2014: `$50.000`; 2015–2016: `$60.000`; 2017–2019: `$70.000`; 2020–2024: `$100.000`; 2025–2026: `$150.000`), current baseline `$14.760.000` per socio / `$177.120.000` total across 12 active members, reserve fund `$2.400.000` (`$200.000` per socio).
  - §3 entry equalization (`IGUALACION`) and exit settlement (`LIQUIDACION` context).
  - §5 RBAC matrix (personal aportes and read-only summary for `SOCIO`/`SOCIO + es_comite`/`ADMIN`, never `USUARIO`; 1-click monthly checklist `ADMIN` only).
- `docs/FEATURES.md` (features 4–5 for `SOCIO`/`ADMIN`, 1–5 for `SOCIO + es_comite`, 11 for `ADMIN` 1-click monthly checklist).
- `docs/API_ROUTES.md` (§3 `getMisAportesAction`, `getResumenCooperativaAction`, `registrarAportesMensualesAction(anio, mes, socioIds[])` plus supporting admin actions).
- `docs/DATABASE_SCHEMA.md`, `supabase/migrations/20261229120000_initial_schema.sql`, `supabase/seed.sql`, and `docs/decisions/feat-initial-schema.md` / `feat-domain-tdd.md`:
  - `aportes` columns (`fecha_pago`), `fondo_reserva` columns (`fecha`, signed `monto` allowed because `AJUSTE` can be negative).
  - Partial unique index `aportes_mensual_unico_idx` on `(socio_id, anio, mes) WHERE tipo = 'MENSUAL'`.
  - RLS policies: `is_socio()` gates `aportes` SELECT (own rows for `SOCIO`, all for `ADMIN`), `fondo_reserva` SELECT and all writes for `ADMIN` only; `USUARIO` blocked from `aportes` and `fondo_reserva`. Because `security_invoker = true` summary views would give `SOCIO` partial sums under `aportes_select_own_socio`, PR #1 explicitly decided global totals must be computed via service role and only aggregate numbers returned.
  - Seed data: 12 active `SOCIO`/`ADMIN` members plus 1 external `USUARIO` (`es_socio_activo = false, estado = 'ACTIVO'`, `pin_hash = NULL`); 168 `MENSUAL` rows per member from `2013-01` through `2026-12` (`2.016` `aportes` rows total, `$14.760.000` per socio, `$177.120.000` global `total_aportes`); 12 `APORTE` reserve movements of `$200.000` (`$2.400.000` reserve balance).
- Installed Next.js 16.5.3 docs (`node_modules/next/dist/docs/`, `AGENTS.md` rule): `cacheComponents`, `use-server` export rules, `revalidatePath`, `instant` route segment config.

### Deliverables
- Pure domain helpers in `src/lib/calculations.ts` and formatting utilities in `src/lib/aportes/formato.ts`, shared DTO types in `src/lib/aportes/tipos.ts`.
- Zod schema `registrarMovimientoReservaSchema` added to `src/lib/validations/aportes.ts` and exported via `src/lib/validations/index.ts`.
- Server Actions in `src/app/actions/aportes.ts`:
  - `registrarAportesMensualesAction(anio, mes, socioIds, monto?)` (`ADMIN`)
  - `registrarAporteIndividualAction(payload)` (`ADMIN`)
  - `registrarMovimientoFondoReservaAction(payload)` (`ADMIN`)
  - `getMisAportesAction()` (`SOCIO`, `ADMIN`)
  - `getResumenCooperativaAction()` (`SOCIO`, `ADMIN`)
  - `getChecklistAportesMensualesAction(anio, mes)` (`ADMIN`)
  - `getMovimientosFondoReservaAction(limite?)` (`ADMIN`)
- Pure UI interaction orchestrators in `src/lib/aportes/flujos-admin.ts` (confirmation dialogs, client pre-validation, Spanish network fallback errors, optimistic checklist reconciliation).
- Components in `src/components/aportes/`:
  - `resumen-cooperativa-section.tsx` (5 KPI cards, pure)
  - `historial-aportes-section.tsx` (personal total + history table, pure)
  - `checklist-aportes-mensuales.tsx` (month/year selector, search filter, 1-click `Pagado` per pending row, `Registrar todos los pendientes` batch button, summary badges)
  - `formulario-aporte-individual.tsx` (`MENSUAL`/`IGUALACION`/`LIQUIDACION` individual registration)
  - `formulario-movimiento-reserva.tsx` (`APORTE`/`USO`/`AJUSTE` reserve form, current reserve balance, recent movements table)
- Wiring in `src/components/layout/panel-dashboard.tsx` and role pages `src/app/(panel)/{admin,socio,comite}/page.tsx` (`usuario/page.tsx` unchanged and never calls aportes actions).

---

## 2. Reasoning

1. **Reuse pure domain functions already tested in PR #2, and extract shared rules instead of duplicating logic in UI:**
   `calcularResumenCooperativa` already implements the exact ledger identity (`total_aportes`, `cartera_activa`, `intereses_cobrados`, `fondo_reserva`, `efectivo_disponible`). Rather than re-implementing reserve math or personal totals in components, we added small pure helpers (`calcularTotalAportesPersonales`, `calcularSaldoFondoReserva`, `validarMovimientoContraSaldoReserva`, `planificarAportesMensuales`) to `src/lib/calculations.ts` using `BigInt(0)` accumulators (ES2017 target forbids `0n` literals) and `ErrorDominio` Spanish messages. `calcularResumenCooperativa` was refactored to delegate reserve balance computation to `calcularSaldoFondoReserva` without changing its contract or existing tests.
2. **Aggregate global summary vs. RLS row security:**
   Under RLS with `security_invoker`, a `SOCIO` reading `aportes` only sees their own rows. Summing client-side or with an RLS-scoped view would therefore under-report cooperative `total_aportes` (`$14.760.000` instead of `$177.120.000`). Following the merged PR #1 decision, `getResumenCooperativaAction` checks the session and `puedeVerResumenCooperativa(sesion.rol)` (`SOCIO` or `ADMIN`) **before** touching `createAdminSupabaseClient()`, computes totals on the server, and returns **only the 5 aggregate numbers** — never per-member rows. `createAdminSupabaseClient()` is called lazily inside a `try/catch` so environments without `SUPABASE_SERVICE_ROLE_KEY` (such as CI builds or misconfigured deployments) return a clean Spanish `{ ok: false, error }` result rather than crashing page render.
3. **RLS-scoped SSR client for all other reads and writes (defense in depth):**
   `getMisAportesAction`, `getChecklistAportesMensualesAction`, `getMovimientosFondoReservaAction`, and all three write actions use `createServerSupabaseClient()` (user session cookies) after checking roles in Server Action code. Even if an application-level check regressed, PostgreSQL RLS (`is_admin()`, `is_socio()`, own-row `socio_id` filters) still blocks unauthorized access or cross-member writes.
4. **PostgREST 1000-row page cap vs. 2.016 seeded `aportes` rows:**
   PostgREST defaults to `max-rows = 1000`. The seed alone inserts `2.016` `aportes` rows and reserves/loans/payments will grow unboundedly (`BUSINESS_RULES.md` §2: "no fixed member limit"). Reading with a single `.select()` without pagination silently truncates totals. A shared `obtenerFilasPaginadas` helper fetches fresh `.range(desde, hasta)` batches of `1000` ordered deterministically by `id` until a short page is returned. All totals and historical reserve balance checks therefore include every row, and JS-side filters (e.g., `es_socio_activo === true && estado === "ACTIVO"`) backstop SQL filters.
5. **Postgres `BIGINT` serialization:**
   Supabase/PostgREST can serialize `int8`/`BIGINT` columns as strings when exceeding 32-bit/int4 range or depending on driver settings. A dedicated `aEnteroCOP` converter accepts only integer `number` or `/^-?\d+$/` strings within `Number.isSafeInteger` bounds, rejecting floats or non-numeric strings with a Spanish data-integrity error instead of silently coercing `NaN` or decimals into money math.
6. **Column names and date handling:**
   `aportes` uses `fecha_pago` while `fondo_reserva` uses `fecha`; `registrarMovimientoReservaSchema` uses `fecha` and omits it from `.insert()` when undefined so Postgres `DEFAULT CURRENT_DATE` applies. Dates are rendered with `formatearFechaISO` (pure regex `YYYY-MM-DD` → `DD/MM/YYYY`) instead of `new Date("YYYY-MM-DD").toLocaleDateString(...)` to avoid timezone shifts and locale differences between server and client. COP formatting uses `formatearCOP` (regex thousands grouping with `.` and `-$` for negatives) to avoid `Intl.NumberFormat` non-breaking spaces (`$ 14.760.000` or NBSP separators) that break consistent Spanish formatting and tests.
7. **Duplicate `MENSUAL` protection (two layers + concurrency safety):**
   - `planificarAportesMensuales` partitions requested IDs into `insertarIds` (active and not yet paid for `anio`/`mes`), `omitidosIds` (already paid `MENSUAL` that period), and `noActivosIds`. The action rejects any non-active target (`es_socio_activo = false` or `estado <> 'ACTIVO'`, which excludes external `USUARIO` borrowers whose `estado` is also `'ACTIVO'`), fails with a clear Spanish message if all selected are already paid, and otherwise inserts only `insertarIds` (reporting `omitidos` count in the success message).
   - Partial unique index `aportes_mensual_unico_idx` is the atomic concurrency backstop: any `23505` race between pre-check and insert is caught and translated to a friendly Spanish message asking to refresh the list. No `revalidatePath` runs on failures.
   - Because `IGUALACION` and `LIQUIDACION` must be allowed multiple times in the same month (installment plans, partial settlements), the unique index only applies to `tipo = 'MENSUAL'`, and `registrarAporteIndividualAction` only runs the duplicate pre-check for `tipo === 'MENSUAL'`.
8. **Member eligibility by contribution type:**
   - `MENSUAL` and `IGUALACION`: only cooperative members with `es_socio_activo = true` and `estado = 'ACTIVO'` (monthly dues and entry equalization do not apply to external lenders or retired members).
   - `LIQUIDACION`: allowed for `es_socio_activo = true` **or** `estado = 'RETIRADO'` (exit settlement records tied to actual cooperative members, including members recently retired pending final contribution settlement), and explicitly rejected for external `USUARIO` borrowers (`es_socio_activo = false` and `estado = 'ACTIVO'`). This prevents non-member borrowers from receiving a fake "contribution liquidation".
9. **Reserve fund sign and balance rules:**
   - Zod (`registrarMovimientoReservaSchema`) validates integer-safe `monto` (preprocessing trimmed integer strings), `anio` 2013–2100, optional nullable `socio_id` (verified to exist when provided), optional `fecha`, and observations ≤ 500 chars, with domain-specific messages:
     - `APORTE`: `monto > 0` (direction is positive, stored as positive magnitude).
     - `USO`: `monto > 0` (stored positive, subtracted by `tipo_movimiento`, matching `calcularResumenCooperativa`).
     - `AJUSTE`: `monto !== 0` (signed positive or negative correction, matching PR #1 DB decision not to add `monto > 0` on `fondo_reserva`).
   - `validarMovimientoContraSaldoReserva` sums the entire paginated `fondo_reserva` ledger and rejects any movement whose `saldoResultante < 0`, returning a Spanish message stating the available balance. On success the action returns `saldo_resultante` so the UI updates the displayed reserve balance immediately and calls `router.refresh()` to revalidate server props.
10. **Reserve movements list visibility:**
    `SOCIO` can read `fondo_reserva` directly via RLS (`is_socio()`), and the reserve balance is included in the 5 summary KPIs for `SOCIO`/`ADMIN`. However, `getMovimientosFondoReservaAction` (which can include `socio_id` references and movement detail) is restricted to `ADMIN` because `docs/API_ROUTES.md` and the RBAC matrix only grant summary aggregates to `SOCIO`. `SOCIO` and `SOCIO + es_comite` see `Fondo de Reserva` (`$2.400.000`) in `ResumenCooperativaSection` without fetching movement rows.
11. **`liquidacionesRetiroPagadas: 0` assumption:**
    Net exit settlements (`saldo_a_devolver`) are computed at withdrawal in `historial_novedades_socios` (future PR for `socios` actions) and paid out outside the `aportes` table; there is currently no `pagos_liquidacion` ledger column or action. Passing `liquidacionesRetiroPagadas: 0` to `calcularResumenCooperativa` matches the pure function's documented default and keeps the cash identity exact for all currently modeled ledgers (`aportes`, `prestamos`, `pagos_prestamo`, `fondo_reserva`). This is explicitly documented so PR #5+ can wire actual paid settlement amounts if a payout ledger is introduced.
12. **Pure orchestrators for confirmation & form flows (`flujos-admin.ts`):**
    `vitest.config.mts` only includes `src/**/*.test.ts` under Node environment (no jsdom/testing-library). Interactive behaviors (cancel on `window.confirm` = false, validation before showing confirm dialog, calling `registrarAportesMensualesAction` with only pending IDs, converting server `{ ok: false }` or thrown network exceptions into Spanish inline alerts without crashing) are factored into pure async functions taking injected `confirmar` and `registrar` callbacks. Client components are thin wrappers binding them to `window.confirm`, `useTransition`, local state, and `router.refresh()`. This gives deterministic unit tests for real user flows without adding test dependencies.
13. **Dashboard composition, unique anchors, and `USUARIO` isolation:**
    - `obtenerSeccionesPorRol(rol, esComite)` remains the single source of truth for which sections and anchor IDs each role owns.
    - `PanelDashboard` maps that ordered list into contiguous placeholder `<article>` grids for unimplemented modules (loans, votes, novedades, etc., preserving their existing IDs and Spanish descriptions) and full `<section id="...">` blocks only for:
      - `aportes` and `resumen-cooperativa` when `puedeVerResumenCooperativa(sesion.rol)`,
      - `aportes-mensuales` when `sesion.rol === 'ADMIN'`.
    - Because each section in `obtenerSeccionesPorRol` has a unique `id` and each is emitted once (either `<article>` or `<section>`, never both), every anchor ID appears exactly once. `votos-pendientes` still follows `esComite` independently.
    - Pages enforce `requerirRolParaRuta` first, then only invoke aportes query actions inside role guards (`puedeVerResumenCooperativa` for summary + personal aportes; `rol === "ADMIN"` for checklist and reserve movements). `/usuario` makes **zero** aportes action calls and `PanelDashboard` ignores any accidentally passed aportes props for `USUARIO`.
    - Independent `Promise.all` results are unwrapped into `data` or `error` strings per query so a failure in `getResumenCooperativaAction` renders an inline `role="alert"` banner inside the summary section while the rest of the dashboard (including `$14.760.000` personal aportes) still renders.
14. **Next.js 16 `cacheComponents`, client boundaries, and React Compiler lint:**
    - All four role pages retain `export const instant = false` (from PR #3's session-dependent rendering under `cacheComponents: true`).
    - Role pages are async Server Components calling Server Actions directly; interactive forms/checklist are `"use client"` components receiving serializable props and calling Server Actions imported from `@/app/actions/aportes` (a `"use server"` module whose runtime exports are only async functions, plus `export type` re-exports).
    - Pure presentational components (`ResumenCooperativaSection`, `HistorialAportesSection`) have no `"use client"` directive so they render efficiently on the server.
    - Client components avoid `new Date()` during render (React Compiler `react-hooks/purity`): server pages compute `obtenerPeriodoActualColombia()` (UTC-5 Colombia offset) once and pass `periodoInicial` down. Props synchronization after `router.refresh()` uses render-time prev-prop comparison rather than `setState` inside `useEffect` (satisfying `react-hooks/set-state-in-effect`).
    - After any successful registration, actions call `revalidatePath` on `/admin`, `/socio`, and `/comite` (the routes that render aportes data) and client components also call `router.refresh()` to update server-rendered props immediately. `USUARIO`'s `/usuario` route is intentionally not revalidated because it displays no aportes data.
15. **Zero new dependencies and no schema migrations:**
    All features fit the existing PR #1 tables, RLS policies, and partial unique index, and existing dependencies (`zod`, `lucide-react`, Next/React/Supabase). Pre-existing unrelated `package.json` entries are left untouched.

---

## 3. Edge Cases & Tests (TDD Evidence)

### Cycle 1 — Domain calculations, validation, and Server Actions
- **Red:**
  - Added `src/lib/calculations-aportes.test.ts` (11 tests), extended `src/lib/validations/aportes.test.ts` for `registrarMovimientoReservaSchema`, and added `src/app/actions/aportes.test.ts` (mocked SSR/admin Supabase query builders, `obtenerSesionActual`, `revalidatePath`, `createAdminSupabaseClient`).
  - Ran `npm test`: failed because `calcularTotalAportesPersonales`, `planificarAportesMensuales`, `validarMovimientoContraSaldoReserva`, `registrarMovimientoReservaSchema`, and `@/app/actions/aportes` did not exist yet.
- **Green:**
  - Implemented helpers, Zod schema, and the 7 Server Actions.
  - Result: **20 test files, 272 tests passed**, `npx tsc --noEmit` exit 0.
- **Refactor:**
  - Removed redundant type alias in `tipos.ts`, consolidated reserve balance calculation in `calcularResumenCooperativa`, cleaned unused mock locals so ESLint reports 0 warnings and 0 errors.
  - Corrected three test expectation arithmetic/sort typos discovered when comparing against deterministic implementation order (`15_760_000`, `2_150_000`, and checklist sorted by `nombre_completo` yielding `[Socio Dos, Socio Tres, Socio Uno]`).

**Covered scenarios (Cycle 1):**
- `obtenerCuotaMensual` defaults: historical quotas by year (e.g., 2013 `$50.000`, 2020 `$100.000`, 2025–2026 `$150.000`) and explicit positive integer override.
- `MENSUAL` batch: unauthenticated, `USUARIO`, and `SOCIO` (with or without `es_comite`) rejected with Spanish errors and zero DB inserts; non-active or external (`es_socio_activo = false`) selected IDs rejected; already-paid IDs skipped (`omitidos`); all-already-paid rejected without insert; partial batch inserts only pending IDs; `23505` race and non-`23505` DB errors mapped to Spanish errors without `revalidatePath`; success revalidates `/admin`, `/socio`, `/comite`.
- `registrarAporteIndividualAction`: Zod Spanish messages for invalid UUID, month 0/13, non-integer or non-positive amounts, invalid date format; active-only enforcement for `MENSUAL`/`IGUALACION`; `LIQUIDACION` allowed for active and retired cooperative members, blocked for external `USUARIO`; duplicate `MENSUAL` pre-check; multiple `IGUALACION` rows in same month allowed; optional `fecha_pago` default vs. explicit date.
- `registrarMovimientoFondoReservaAction`: `ADMIN` only; `APORTE > 0`, `USO > 0`, `AJUSTE != 0` (negative `AJUSTE` allowed down to balance); non-existent associated `socio_id` rejected; full ledger summed across pages so `USO` or negative `AJUSTE` that would make reserve `< 0` is blocked with available balance in Spanish message; valid movement returns `saldo_resultante`; FK `23503` handled.
- `getMisAportesAction`: `SOCIO` and `ADMIN` only (`USUARIO` rejected and admin client never called); queries only own `socio_id` via SSR RLS client (and defense-in-depth JS filter on `socio_id`); `total_aportes` exact integer sum of all own types; `fondo_reserva` and summary not queried.
- `getResumenCooperativaAction`: `SOCIO` and `ADMIN` allowed, `USUARIO`/anonymous rejected **before** `createAdminSupabaseClient()` is called; paginates `2.016+` `aportes` rows across `.range()` pages so global `total_aportes` is exact (`$177.120.000` in baseline fixtures); returns only the 5 aggregate numbers (no `aportes` array or per-socio details); handles string-encoded `BIGINT`; missing service role key or thrown errors return Spanish `{ ok: false }` instead of throwing.
- `getChecklistAportesMensualesAction`: `ADMIN` only (`SOCIO`, `SOCIO + es_comite`, `USUARIO` all rejected); lists active socios sorted by `nombre_completo`, matches `MENSUAL` rows for `(anio, mes)` only (ignores `IGUALACION` in same month and `MENSUAL` in other months), computes `cuota_sugerida = obtenerCuotaMensual(anio)`, `total_pagados`, `total_pendientes`, and correct per-row `pagado`/`aporte_id`/`monto`/`fecha_pago`.
- `getMovimientosFondoReservaAction`: `ADMIN` only; `limite` applied; most recent movements ordered by `fecha`/`id`; string `monto` converted to safe integers.

### Cycle 2 — Flow orchestrators, components, dashboard, and role pages
- **Red:**
  - Added `src/lib/aportes/flujos-admin.test.ts`, `src/components/aportes/aportes-sections.test.ts`, and expanded `src/components/layout/panel-dashboard.test.ts` and `src/app/(panel)/role-pages.test.ts` (mocking `next/navigation`, `@/app/actions/aportes`, `@/lib/auth/session` where appropriate).
  - Ran the 4 suites: **4 test files failed** (missing `flujos-admin` module and missing UI component modules; `PanelDashboard`/role pages still placeholders not rendering KPIs or invoking aportes actions).
- **Green:**
  - Implemented `flujos-admin.ts`, the 5 aportes components, `PanelDashboard` module mapping, and `admin`/`socio`/`comite` page wiring.
  - Result: all 4 Cycle 2 suites pass; full suite **22 test files, 293 tests passed** (`npm test` exit 0), `npx tsc --noEmit` exit 0, `npm run lint` exit 0 (0 errors, 0 warnings).
  - Also fixed a JSX adjacent-expression separator (`{nombre} {anio}` renders `Febrero<!-- --> <!-- -->2026` in `renderToString`) by emitting a single template string `` {`${obtenerNombreMes(aporte.mes)} ${aporte.anio}`} ``.

**Covered scenarios (Cycle 2):**
- Cancel on confirm never calls Server Action; already-paid row click short-circuits without even opening confirm dialog; batch action sends only pending IDs; all-paid batch returns Spanish info error without opening confirm; thrown server/network exceptions never leak English stack messages (`network`, `fetch failed`) to UI.
- Individual aporte and reserve forms run Zod validation **before** `window.confirm` (invalid amounts show inline Spanish `role="alert"` without confirm prompt); confirmation text includes member name, type label, formatted COP amount, and period; reserve negative `AJUSTE` confirmation explains balance decreases by `$50.000` and updates local displayed balance from `saldo_resultante`.
- SSR HTML assertions verify 5 exact Spanish KPI labels and formatted COP values, absence of English labels (`Total Assets`, `Dashboard`, `Cash Available`), `solo lectura` note, personal total strip, `overflow-x-auto` table wrappers, exact `aria-label="Marcar como pagado a <Nombre> en <Mes> de <Año>"` on pending rows only, `Pagado`/`Pendiente` badges, and all form labels/options in Spanish.
- `PanelDashboard` tests verify `USUARIO` sees neither anchor IDs nor COP amounts even when aportes props are passed; `SOCIO` (non-committee) sees personal + summary sections and no admin or committee anchors; `SOCIO + es_comite` additionally sees `votos-pendientes` once; `ADMIN` (with and without `esComite`) sees checklist, both forms, summary, personal history, loan/novedad placeholders, and each anchor ID exactly once.
- `role-pages.test.ts` verifies `/usuario` calls zero aportes actions; `/socio` and `/comite` call only `getResumenCooperativaAction` and `getMisAportesAction` (1 call each, zero calls to checklist or reserve movements) and never render `id="aportes-mensuales"`; `/admin` calls all 4 query actions once and renders all modules; failure of `getResumenCooperativaAction` renders `role="alert"` with its exact Spanish error message while personal aportes (`$14.760.000`) still render.

---

## 4. Manual Verification Steps (after running Supabase migrations + `seed.sql`)

### Demo accounts
| Profile | Cédula | PIN | Expected landing |
| :--- | :--- | :--- | :--- |
| Admin / Treasurer (also Socio 01) | `1000000001` | `1234` | `/admin` |
| Regular member (`SOCIO`) | `1000000004` | `1234` | `/socio` |
| Committee member (`SOCIO` with `es_comite`) | another seeded socio with `es_comite = true` (or toggle on a socio other than Socio 01) | `1234` | `/comite` |
| External borrower (`USUARIO`) | `1000000099` | *(none — cédula only)* | `/usuario` |

### Expected baseline figures (fresh seed)
- Global `Total de Aportes` card: **$177.120.000**
- `Fondo de Reserva` card: **$2.400.000** (12 × `$200.000` `APORTE`)
- Personal `Total acumulado de aportes` for any seeded active member (`1000000001` or `1000000004`): **$14.760.000** (168 `MENSUAL` payments from 2013–2026 totaling `$14.760.000`)
- Current seed has **every month of 2026 already paid** for all 12 active members.

### Scenario A — `USUARIO` isolation
1. Log in with cédula `1000000099` only.
2. Land on `/usuario`: confirm only `Mis Préstamos Activos` and `Solicitar Nuevo Préstamo` cards appear.
3. Confirm `Mis Aportes`, `La Cooperativa`, and `Aportes del Mes` links are absent from the nav menu, and scrolling does not reveal `id="aportes"`, `id="resumen-cooperativa"`, or `id="aportes-mensuales"`.

### Scenario B — `SOCIO` read-only summary and own history
1. Log in with cédula `1000000004` and PIN `1234`.
2. On `/socio`:
   - Click `Mis Aportes` in the menu (`#aportes`): table loads with personal `Total acumulado` `$14.760.000` and monthly entries formatted `DD/MM/YYYY` and `$150.000` for 2025–2026 rows.
   - Click `La Cooperativa` (`#resumen-cooperativa`): the 5 KPI cards render `Total de Aportes` `$177.120.000` and `Fondo de Reserva` `$2.400.000` (plus cartera/intereses/efectivo). Confirm there are no registration buttons or checklist controls.

### Scenario C — `ADMIN` checklist and batch on an unpaid period (use year 2027)
> **Important:** Do **not** test 1-click payment on a 2026 month with fresh seed data — 2026 is seeded 100% paid for all 12 active members, so every row already shows `Pagado`. Select **year 2027** (any month) for clean 1-click testing.

1. Log in with `1000000001` / PIN `1234` and click `Aportes del Mes` (`#aportes-mensuales`).
2. In the checklist, choose month `Enero` and year `2027`:
   - Summary shows `Pagados: 0`, `Pendientes: 12`, `Cuota sugerida: $150.000`.
   - Each row shows a `Pendiente` badge and a `Pagado` action button (`aria-label="Marcar como pagado a ... en Enero de 2027"`).
3. Click `Pagado` on `Socio 01`:
   - Browser confirm dialog appears with the member name, `$150.000`, and `Enero de 2027`.
   - Press **Cancelar**: nothing changes.
   - Click `Pagado` again and press **Aceptar**: inline success message appears, row badge switches to `Pagado`, summary updates to `Pagados: 1, Pendientes: 11`, and the `Resumen` `Total de Aportes` above increases from `$177.120.000` to **`$177.270.000`** (via `router.refresh()`).
4. Use the search box to filter by a partial name or cédula, then click `Registrar todos los pendientes` (which applies to all pending members of the period regardless of filter): confirm dialog states the number of pending quotas; accepting registers the remaining 11 quotas and updates the summary to `Pagados: 12, Pendientes: 0`.
5. Clicking `Registrar todos los pendientes` again shows the Spanish notice that everyone is already paid (or button is disabled when pending count is 0).

### Scenario D — `ADMIN` individual contribution (`IGUALACION`, `LIQUIDACION`, duplicate `MENSUAL`)
1. In `FormularioAporteIndividual` (within `#aportes-mensuales`):
   - Try entering monto `0` or leaving required fields invalid and submitting: inline Spanish error appears and **no** confirm dialog opens.
   - Select a socio, `Tipo de aporte = Igualación`, `Año = 2027`, `Mes = 4`, `Monto = 2000000`, add observations `Aporte de igualación`, submit and confirm: success alert appears, `Historial de Aportes Mensuales` (if the admin's own socio was chosen) and `Total de Aportes` update accordingly. Repeat once more for the same month/type: both `IGUALACION` rows succeed (only `MENSUAL` is unique per month).
   - Try `Tipo de aporte = Mensual` for a socio/month that already has `MENSUAL` paid (e.g., any 2026 month): blocked with Spanish duplicate message, no duplicate row created.

### Scenario E — `ADMIN` reserve fund movements and non-negative balance rule
1. In `FormularioMovimientoReserva`:
   - Current balance starts at `$2.400.000`.
   - Register `USO` (`Uso del fondo`) of `100000` for 2027, observaciones `Apoyo emergencia familiar`, confirm: local balance immediately updates to **`$2.300.000`**, new row appears at top of `Movimientos recientes` (`Uso del fondo`, `$100.000`, `dd/mm/2027`), and the `Fondo de Reserva` KPI card updates after refresh.
   - Register `AJUSTE` (`Ajuste de saldo`) of `-50000` for 2027: confirmation explicitly states it **decreases** balance by `$50.000`; after accept, balance shows `$2.250.000`.
   - Attempt `USO` of `999999999` (`AJUSTE` with `0` is also blocked): validation or balance check rejects it with a Spanish message showing the current available balance, and the reserve balance never goes negative.
2. Log out and log in as `SOCIO` (`1000000004` / `1234`) to confirm `Fondo de Reserva` KPI now reflects the updated reserve balance while personal `Total acumulado` remains `$14.760.000` (reserve movements do not inflate `aportes`).

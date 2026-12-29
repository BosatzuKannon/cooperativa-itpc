# Decision Log — `feat/domain-tdd` (PR #2: Domain Calculations, Zod Schemas & Vitest TDD Suite)

## 1. Context & Goal

Implement the pure domain calculation layer and input-validation layer for **Fondo ITPC**, together with Vitest unit testing configured and executed under strict **Test-Driven Development (TDD)**.

### Sources read and applied
- `AGENTS.md` and `.opencode/AGENTS.md`
- `.opencode/agents/agent-rules.md` (mandatory Red → Green → Refactor TDD, strict TypeScript without `any`, integer-only COP math, 100% Spanish errors/messages, defense-in-depth security, Git/PR workflow, decision log before commits)
- `.opencode/agents/domain-agent.md` (deliverables in `src/lib/calculations.ts` and `src/lib/validations/`, retirement guard, committee voting rules, treasurer override, two-tier login)
- `docs/BUSINESS_RULES.md` (quota schedule & 2026 baseline, entry/exit rules, blocked withdrawal, committee approval rules, interest rates, payments split, RBAC matrix)
- `docs/DATABASE_SCHEMA.md` and `supabase/migrations/20261229120000_initial_schema.sql` (exact column names, `CHECK`/`UNIQUE` constraints, `NUMERIC(5,2)` rates, nullable `TEXT` fields, table defaults)
- `docs/API_ROUTES.md` and `docs/FEATURES.md` (Server Action inputs, role permissions, dashboard totals, PDF extracto access)

### Deliverables
- Branch `feat/domain-tdd` (from up-to-date `origin/main` at `5fbd92f`, which already includes merged PR #1 and the CI workflow `.github/workflows/deploy.yml`).
- Test tooling: `zod` (`^4.6.7`), `vitest` (`^4.1.12`), `vitest.config.mts`, `"test": "vitest run"` in `package.json`.
- Pure domain code: `src/lib/types.ts`, `src/lib/errors.ts`, `src/lib/calculations.ts`.
- Zod validation schemas: `src/lib/validations/{common,auth,prestamos,pagos,aportes,novedades,index}.ts`.
- Vitest suites: `src/lib/calculations.test.ts` and `src/lib/validations/{auth,prestamos,pagos,aportes,novedades}.test.ts` (+ shared Spanish-message test helper).
- This decision log.

---

## 2. Reasoning

1. **Pure, dependency-free domain core:** `calculations.ts` and `validations/` must not import Supabase clients, Next.js runtime APIs, or environment variables so they run identically in Vitest, Node Server Actions, and Next.js build/type-check phases (CI runs `npm test` and `npm run build` with only public env vars in build).
2. **Exact integer COP arithmetic:** Every peso amount is validated with `Number.isSafeInteger` before any arithmetic. Intermediate sums and interest products use `BigInt(...)` constructor calls (avoiding `n` literals because `tsconfig.json` targets `ES2017`) and are converted back to safe `number` values only after an explicit `Number.MAX_SAFE_INTEGER` range check. No money value is ever multiplied/divided by a floating-point number.
3. **Schemas mirror database insert columns:** Zod object keys use the exact `snake_case` Spanish column names from `docs/DATABASE_SCHEMA.md` so Server Actions can pass validated output (or mapped slices of it) straight into Supabase `.insert()` / `.update()` calls. Positional Server Action parameters (`votarPrestamoAction(prestamoId, voto, comentario?)`, `registrarAportesMensualesAction(anio, mes, socioIds[])`, etc.) are wrapped by the Server Action into `{ prestamo_id, voto, comentario }` or `{ anio, mes, socio_ids }` objects before parsing.
4. **Errors are domain-typed and 100% Spanish:** Business rule violations throw `ErrorDominio` (or its subclass `ErrorRetiroBloqueado`), carrying clear Spanish `.message` strings so Server Actions can surface them directly in Spanish toasts/UI alerts without translation maps. Zod validation issues are customized on **every** check so Zod's default English messages (`Invalid input`, `Too small`, `Invalid string`, etc.) never leak to users.

---

## 3. Decisions Made

### A. Vitest 4, Node 20 CI compatibility, and config file extension
- Chose `vitest@^4.1.12` (`^4.1.12`, installed `4.1.12`) instead of Vitest 5: Vitest 4 supports Node `^20.0.0 || ^22.0.0 || >=24.0.0`, matching `.github/workflows/deploy.yml` (`node-version: "20"`), whereas Vitest 5 requires Node 22+.
- Named the config `vitest.config.mts` instead of `vitest.config.ts`: `package.json` has no `"type": "module"`, and `.mts` prevents Vite/Vitest's native config loader warning about ESM syntax in a CJS-loaded `.ts` file. `tsconfig.json` already includes `**/*.mts`.
- Config sets `resolve.alias["@"]` → `./src` and `test.include: ["src/**/*.test.ts"]` with `environment: "node"`, no global test APIs (tests explicitly import `{ describe, it, expect }` from `"vitest"`), and `"test": "vitest run"` in `package.json` scripts so CI's `npm test --if-present` actually runs tests.

### B. Canonical enum arrays and types in `src/lib/types.ts`
- Single source of truth `as const` tuples (`ROLES_USUARIO`, `ESTADOS_PRESTAMO`, `TIPOS_APORTE`, `MODALIDADES_PAGO_IGUALACION`, `TIPOS_NOVEDAD_SOCIO`, `ESTADOS_SOCIO`, `TIPOS_MOVIMIENTO_RESERVA`, `VOTOS_COMITE`) with derived string-union types (`RolUsuario`, `EstadoPrestamo`, etc.) and `z.enum(TUPLA, 'mensaje en español')` reusing the exact same tuples.
- All values match the SQL `CHECK (... IN (...))` constraints in the merged PR #1 migration character-for-character.

### C. Monthly quotas (`obtenerCuotaMensual`)
- Implements `BUSINESS_RULES.md` §2 schedule: 2013–2014 → 50.000, 2015–2016 → 60.000, 2017–2019 → 70.000, 2020–2024 → 100.000, 2025–2026 → 150.000.
- **Years after 2026:** return the current base quota (`150.000`), treating `2025–2026` as the currently defined base rate rather than making future contribution registration fail.
- **Years before 2013 or non-integer years:** throw `ErrorDominio` in Spanish (cooperative history starts in 2013; `2013` also enforced in Zod `anioSchema`).
- Verified invariant in tests: summing 12 months per year from 2013 to 2026 yields **$14.760.000 COP per socio** and **$177.120.000 COP** for 12 socios.

### D. Interest calculation (`calcularInteresMensual`)
- Accepts `number | string` for `tasa` because Supabase PostgREST frequently serializes `NUMERIC` columns as strings (`"3.00"`).
- Default rate: `3.00` (`TASA_INTERES_MENSUAL_DEFECTO`).
- **Rate parsing without float multiplication:**
  - String input: trimmed and matched against `/^\d{1,3}(\.\d{1,2})?$/`; padded with `padEnd(2, "0")` on the decimal part and converted to integer basis points (centésimas de punto porcentual) via `BigInt`.
  - Number input: checked `Number.isFinite` and `0 <= tasa <= 999.99`, converted with `String(tasa)` (and rejected if it doesn't match the decimal format), so `1.234` fails and `1.5` → `150` basis points cleanly. Scientific-notation edge inputs are normalized via `toFixed(2)` only after range validation.
- **Rounding rule:** Interest on an unchanged principal balance is rounded **per month** to the nearest integer peso with **half-up** (`(saldoCapital * basisPoints + 5000) / 10000` in exact `BigInt` integer division), then multiplied by `meses`. Rounding per month ensures the same monthly interest figure is used on statements regardless of whether it is collected monthly or accumulated over several months.
- Validates `saldoCapital >= 0` safe integer and `meses >= 1` safe integer; throws `ErrorDominio` in Spanish otherwise.

### E. Loan payments (`aplicarPagoPrestamo`)
- Only `ACTIVO` and `EN_MORA` loans can receive payments (`PENDIENTE_APROBACION`, `APROBADO`, `RECHAZADO`, `CANCELADO` throw `ErrorDominio`). Aligns with `API_ROUTES.md` and DB `CHECK (saldo_capital >= 0)` / `CHECK (abono_capital >= 0)` / `CHECK (pago_intereses >= 0)`.
- `abono_capital` and `pago_intereses` must be non-negative safe integers and at least one must be `> 0` (an all-zero payment is rejected).
- **Overpayment (`abono_capital > saldo_capital`):** throws `ErrorDominio` in Spanish rather than silently clamping to zero or allowing a negative `saldo_capital` that would violate the DB `CHECK`. Prevents mis-keyed payments from corrupting principal tracking silently.
- New balance = `saldo_capital - abono_capital` (`pago_intereses` never reduces principal). If new balance is `0`, returns `estado: 'CANCELADO'`; otherwise preserves the current state (`ACTIVO` stays `ACTIVO`, `EN_MORA` stays `EN_MORA` — exiting mora requires explicit review, not automatic side effects inside a pure payment calculation).
- Returns `{ saldo_capital, estado }` matching `prestamos` update columns directly.

### F. Member exit & blocked withdrawal (`calcularLiquidacionRetiro`)
- Computes `deuda_cruzada = capital_pendiente + intereses_pendientes` and `saldo_a_devolver = total_aportes - deuda_cruzada` with exact `BigInt` sums and non-negative safe-integer guards on all three inputs.
- **Guard order:** input validation runs **first** (`ErrorDominio` for negative/float inputs), and only valid numeric inputs with `saldo_a_devolver < 0` raise `ErrorRetiroBloqueado` (`extends ErrorDominio`) so callers can distinguish a validation error from a business-rule blocked retirement.
- When `saldo_a_devolver >= 0` (including exact `0`), returns the exact `historial_novedades_socios` audit columns (`tipo_novedad: 'RETIRO'`, `total_aportes_liquidados`, `deuda_cruzada`, `saldo_a_devolver`) plus explicit target statuses (`estado_socio: 'RETIRADO'`, `estado_prestamos: 'CANCELADO'`) so the Server Action can atomically settle active loans, mark the member `RETIRADO`, and insert the history row.

### G. Committee voting, self-vote guard, and RBAC alignment
- `MiembroComite` = `{ perfil_id, socio_id, rol, es_comite, activo }`:
  - `perfil_id` is `perfiles.id` (`auth.users.id`, matching `aprobaciones_prestamo.comite_perfil_id`).
  - `activo` is supplied by the Server Action from member/profile status (e.g., `socios.estado === 'ACTIVO'`), since "active committee members" governs unanimity (`BUSINESS_RULES.md` §4.B).
  - `rol` is included deliberately so **`USUARIO` can never vote**, even if `perfiles.es_comite` were mistakenly set to `true` on an external borrower's profile. `BUSINESS_RULES.md` §5 RBAC matrix explicitly marks `USUARIO` → Vote: **No**, `ADMIN` → **Only if `es_comite`**, `SOCIO + es_comite` → **Yes**, `SOCIO` → **No**. Helper `puedeVotarPrestamo(rol, esComite)` implements `(rol === 'ADMIN' || rol === 'SOCIO') && esComite` and is shared by `evaluarVotoComite`, `obtenerMiembrosElegibles`, and the Server Actions.
- **`calcularEstadoAprobacion(prestamoSocioId, miembrosComite, votos)`** (pure tally):
  - Eligible voters = unique profiles with `(rol === 'ADMIN' || rol === 'SOCIO')`, `es_comite === true`, `activo === true`, and `socio_id !== prestamoSocioId` (self-request exclusion by `socio_id`, never just `perfil_id`).
  - Any `RECHAZADO` from an eligible voter → `'RECHAZADO'` (checked before unanimity).
  - `'APROBADO'` **only if `elegiblesIds.size > 0`** and every eligible `perfil_id` has an `'APROBADO'` vote. Explicit size check prevents JavaScript's vacuous `[].every(...) === true` from approving loans when the committee has zero eligible members.
  - Votes from profiles outside `elegiblesIds` (e.g., someone later removed from the committee) do not count toward approval or denial in a fresh tally.
- **`evaluarVotoComite(...)`** (single-vote guard + tally for `votarPrestamoAction`):
  - Rejects voting unless loan `estado === 'PENDIENTE_APROBACION'`.
  - Rejects voter if not eligible to vote (`!puedeVotarPrestamo || !activo`).
  - **Self-vote guard:** rejects if `votante.socio_id !== null && votante.socio_id === prestamo.socio_id` (Spanish `ErrorDominio`), for both `APROBADO` and `RECHAZADO`.
  - **Duplicate-vote guard:** rejects if `votosPrevios` already contains `comite_perfil_id === votante.perfil_id` (defense in depth alongside DB `UNIQUE (prestamo_id, comite_perfil_id)`).
  - Immutably appends `{ comite_perfil_id, voto }` to a new `votos` array (does not mutate caller arrays) and returns `{ estado, votos }` so the Server Action inserts the vote and updates `prestamos.estado` only when changed.

### H. Treasurer override (`overridePrestamoRechazado`)
- Requires `rol === 'ADMIN'` and `estadoActual === 'RECHAZADO'`; committee flag or `SOCIO` role alone never allows overriding (`BUSINESS_RULES.md` §4.B and §5).
- `motivo_excepcion` is optional: trimmed; empty/whitespace/`null`/`undefined` normalized to `null` (so DB `TEXT NULL` stays clean). Returns `{ estado: 'APROBADO', motivo_excepcion }`.

### I. Cooperative dashboard totals (`calcularResumenCooperativa`)
Defines explicit formulas for `getResumenCooperativaAction()` (`API_ROUTES.md` §3 — accumulated contributions, active loan portfolio, earned yields, reserve fund, and available cash):
- `total_aportes` = sum of all `aportes.monto` (all types: `MENSUAL`, `IGUALACION`, `LIQUIDACION`, across active and retired members — matches `BUSINESS_RULES.md` "acumulados" and DB `SELECT` summary intent).
- `cartera_activa` = sum of `saldo_capital` for loans in `ACTIVO` or `EN_MORA`.
- `intereses_cobrados` = sum of `pagos_prestamo.pago_intereses` (yields actually collected, integer COP; no accrual of uncollected interest to avoid inventing float/mora accrual rules not specified in `BUSINESS_RULES.md`).
- `fondo_reserva` = `+monto` for `'APORTE'`, `-monto` for `'USO'`, signed `+monto` for `'AJUSTE'`. `'APORTE'` and `'USO'` reject negative `monto` with Spanish `ErrorDominio` because direction is carried by `tipo_movimiento`; `'AJUSTE'` accepts positive or negative signed corrections (consistent with PR #1's decision not to add a `monto > 0` check on `fondo_reserva`).
- **Disbursed principal (`capitalDesembolsado`):** sum of `monto_solicitado` for loans with `estado` in `('ACTIVO', 'EN_MORA', 'CANCELADO')` OR non-null `fecha_desembolso`. Pending/rejected loans and `APROBADO` loans awaiting disbursement (`fecha_desembolso = null`) do not remove cash from the cooperative.
- **`efectivo_disponible`:** `total_aportes + sum(abono_capital) + intereses_cobrados - capitalDesembolsado - fondo_reserva - liquidacionesRetiroPagadas` (where `liquidacionesRetiroPagadas` is an optional non-negative COP parameter defaulting to `0` for payouts of net settlement balances already paid to retired members).
  - Cash accounting identity tested in suite: with reserve held apart from operating cash, `cartera_activa + efectivo_disponible + fondo_reserva + liquidacionesRetiroPagadas = total_aportes + intereses_cobrados` (holding for loans with `saldo_capital` consistent with disbursed principal minus principal paid).

### J. RBAC helper functions
- `requierePin(rol)`: `true` for `'ADMIN'` and `'SOCIO'`, `false` for `'USUARIO'` (drives `checkCedulaAction` `requiresPin`).
- `puedeVerResumenCooperativa(rol)`: `true` for `'SOCIO'` and `'ADMIN'`, `false` for `'USUARIO'`.

### K. Zod 4 design in `src/lib/validations/`
- **`z.preprocess` instead of `z.coerce.number()`:** `z.coerce.number()` turns `""` into `0`, which is dangerous for money (an empty amount field would silently become a valid `0`). Our preprocessors only convert strings matching `/^-?\d+$/` via `Number(...)`, return `undefined` (or the configured default like `0` on payment components) for empty/null inputs, and turn non-integer strings into `NaN` so they fail with the schema's explicit Spanish `z.number(...)` message.
- **Explicit Spanish message on every check:** `z.string(msg)`, `z.number(msg)`, `.int(msg)`, `.min(max, msg)`, `.max(max, msg)`, `.positive(msg)`, `.regex(re, msg)`, `z.enum(vals, msg)`, `z.uuid(msg)`, `z.email(msg)`, `z.boolean(msg)`, and `ctx.addIssue({ code: "custom", message })` all specify custom Spanish text. A shared test helper `esperarFalloEnEspanol` asserts every failure produces ≥1 issue and **none** matches Zod's English default patterns (`Invalid input`, `Too small`, `Expected`, `must match pattern`, `received `, etc.).
- **100% snake_case DB-aligned output shapes:**
  - `common.ts` shared primitives exported (`cedulaSchema` 5–15 digits, `pinSchema` 4 digits, `uuidSchema`, COP integer schemas, `tasaInteresMensualSchema` max 2 decimals `0`–`999.99` default `3`, `fechaIsoOpcionalSchema` verifying real calendar dates via UTC round-trip so `2026-02-30` and `2026-02-29` fail, `nombreCompletoSchema`, phone/email optional normalizers).
  - Optional `TEXT` fields (`motivo_solicitud`, `comentario`, `motivo_excepcion`, `periodo_interes`, `observaciones`, `telefono`, `email`) normalize `''`/whitespace/`undefined`/`null` → `null` and trim values, matching nullable DB columns cleanly.
  - Optional `DATE` fields (`fecha_pago`, `fecha_desembolso`, `fecha_ingreso`) normalize empty → `undefined` so the key is omitted in JSON serialization and PostgreSQL's `DEFAULT CURRENT_DATE` applies.
  - **`auth.ts`:** `cedulaSchema`, `pinSchema`, `loginSchema`, `crearLoginSchemaPorRol(rol)` (enforces PIN required for `ADMIN`/`SOCIO`, optional for `USUARIO`), and `pinConfirmacionSchema` (`pin` + `confirmarPin` match).
  - **`prestamos.ts`:** `solicitarPrestamoSchema`, `votarPrestamoSchema`, `overridePrestamoSchema`, `crearYDesembolsarPrestamoSchema`. In `crearYDesembolsarPrestamoSchema`, `nombre_completo` is optional because existing borrowers are looked up by `cédula` and auto-filled; the Server Action must enforce `nombre_completo` presence when `buscarPersonaPorCedulaAction` returns `found = false` (documented in JSDoc). Optional `prestamo_id` allows disbursing an existing `APROBADO` loan.
  - **`pagos.ts`:** `registrarPagoPrestamoSchema` (`abono_capital`/`pago_intereses` default `0`, integer `>= 0`, `superRefine` requiring at least one `> 0` with Spanish message).
  - **`aportes.ts`:** `registrarAportesMensualesSchema` (`anio` 2013–2100, `mes` 1–12, `socio_ids` non-empty UUID array without duplicates, optional `monto` defaulting via `.transform` to `obtenerCuotaMensual(anio)` — yields `$150.000 COP` in 2025–2026 as specified in `API_ROUTES.md`); and `registrarAporteIndividualSchema` for single `aportes` rows with `tipo` default `'MENSUAL'`.
  - **`novedades.ts`:** `registrarIngresoSocioSchema` (`pin` in plaintext input so Server Action can hash to `pin_hash` and set Auth credentials; `modalidad_pago` required `'CONTADO' | 'CUOTAS_IGUALACION'`; `monto_igualacion_esperado` positive integer COP required per `BUSINESS_RULES.md` §3.A equalization rule), `retirarSocioSchema`, `toggleComiteSchema`.
  - **`numero_cuotas` intentionally NOT included on `registrarIngresoSocioSchema`:** `historial_novedades_socios` has no `numero_cuotas` column in `DATABASE_SCHEMA.md` or the merged SQL migration (equalization installment payments are recorded in `aportes` with `tipo = 'IGUALACION'`). Inventing an unstored field on the action payload would create false expectations.
  - **`index.ts` barrel:** re-exports all schemas and `z.infer` input/output types. TypeScript `z.infer` types are used everywhere — zero `any`.
- **Mass-assignment defense:** Zod `z.object(...)` defaults to stripping unknown keys; tests assert that injecting `rol: 'ADMIN'`, `estado: 'CANCELADO'`, `es_comite: true`, or `pin_hash` is stripped from parsed output. Server Actions also explicitly pick columns before calling Supabase.

---

## 4. Edge Cases & Tests (TDD Evidence)

### TDD Cycle 1 — Domain calculations (`src/lib/calculations.test.ts`)
- **Red (run 1):** Wrote `calculations.test.ts` (62 cases) first and ran `npm test` before creating `calculations.ts`/`types.ts`/`errors.ts`. Result: failed suite (`Error: Cannot find module './calculations'`).
- **Green (run 2):** Implemented `types.ts`, `errors.ts`, `calculations.ts` and ran `npm test`. Result: **61 passed, 1 failed** — the failing test exposed a real RBAC defect in our initial draft: `puedeVotarPrestamo('USUARIO', true)` returned `true`, violating `BUSINESS_RULES.md` §5 (`USUARIO` can never vote). Fixed `puedeVotarPrestamo` to require `ADMIN` or `SOCIO` role plus `esComite`.
- **Red → Green hardening on `MiembroComite.rol`:** Added a failing test proving that a `perfiles` row with `rol: 'USUARIO'` and `es_comite: true` cannot cast a vote in `evaluarVotoComite` nor count as an eligible committee member in `calcularEstadoAprobacion`. Confirmed Red (`AssertionError: expected function to throw an error, but it didn't`), then added `rol` to `MiembroComite` and enforced `puedeVotarPrestamo` in eligibility checks. Result: **63/63 passing**.
- **Refactor (kept green):** Unified tally logic in a single `tallarVotos` helper shared by `calcularEstadoAprobacion` and `evaluarVotoComite`, removed an unused `assertEnteroCOPPositivo` helper and stray export so `eslint` reports zero warnings.

### TDD Cycle 2 — Zod validations (`src/lib/validations/*.test.ts`)
- **Red:** Wrote 5 test files (`auth.test.ts`, `prestamos.test.ts`, `pagos.test.ts`, `aportes.test.ts`, `novedades.test.ts`) before creating any schema modules. Ran `npm test`: **5 failed suites** (`Cannot find module './auth'`, `./prestamos'`, etc.), 63 calculation tests still passing.
- **Green:** Implemented `common.ts`, `auth.ts`, `prestamos.ts`, `pagos.ts`, `aportes.ts`, `novedades.ts`, `index.ts`. Ran `npm test`: **6 test files passed, 100/100 tests passed** on first Green run.
- **Refactor (kept green):** Simplified `preprocessEntero` so `null` and `undefined` consistently map to the configured default (`0` for payment parts, `undefined` for optional/required amounts), avoiding `null` leaking into `.optional()` inner schemas. Re-ran tests, `tsc`, `eslint`, `build`: all green, zero lint warnings.

### Edge cases explicitly covered by automated tests
- Historical quota boundaries (2013, 2014, 2015, 2016, 2017, 2019, 2020, 2024, 2025, 2026, 2027), pre-2013 rejection, non-integer year, exact $14.760.000 / $177.120.000 historical baseline.
- Interest default 3%, `NUMERIC` string input `"3.00"`, editable rates (`1.5`, `"0.75"`, `0%`, `999.99`), half-up rounding (`3703.68 → 3704`, `49.995 → 50`, exact half peso `0.5 → 1`), multi-month multiplication, float/negative capital, invalid `meses`, out-of-`NUMERIC(5,2)` rates, >2 decimal places.
- Payment split (`abono_capital` vs `pago_intereses`), interest-only payment keeping principal and state, exact payoff → `CANCELADO`, overpayment rejection, zero-total payment rejection, negative/float COP rejection, non-active loan states rejection.
- Retirement exact zero balance allowed (`saldo_a_devolver === 0`), no-debt full payout, blocked withdrawal `< 0` throwing `ErrorRetiroBloqueado` (and not for invalid negative/float input), Spanish `/bloquead/i` message.
- Unanimous voting requiring all active committee members (excluding inactive `es_comite` and non-committee members), self-request exclusion from required votes, self-vote block for both vote types, non-vacuous unanimity (0 eligible voters never auto-approves), instant `RECHAZADO`, duplicate vote prevention, non-committee / inactive / `USUARIO` voters rejected, voting blocked on non-`PENDIENTE_APROBACION` loans, immutable vote list.
- Override by `ADMIN` on `RECHAZADO` with trimmed/empty/`null` note, blocked for `SOCIO`/`USUARIO` and on all non-`RECHAZADO` states.
- Dashboard zero state, full ledger identity with `ACTIVO`, `EN_MORA`, `CANCELADO`, `PENDIENTE_APROBACION`, `RECHAZADO`, and not-yet-disbursed `APROBADO` loans, reserve `APORTE`/`USO`/`AJUSTE` signs, paid exit settlements, negative `APORTE`/`USO` reserve movements rejected.
- Two-tier login for `USUARIO` vs `SOCIO`/`ADMIN`, cédula format (5–15 digits), PIN leading zeros (`"0123"`), PIN confirmation mismatch, UUID validation, loan/payment amount bounds, at-least-one payment component `> 0`, calendar-valid ISO dates (rejecting `2026-02-30`, `2025-02-29`, non-padded months), duplicate/empty `socio_ids`, equalization modalities, Spanish-only Zod error messages across all failure branches, mass-assignment key stripping.

---

## 5. Verification & Tests (run before committing)

All commands executed on branch `feat/domain-tdd`:
- `npm test` (`vitest run`) → **exit code 0** — 6 test files passed, **100/100 tests passed**.
- `npx tsc --noEmit` → **exit code 0** — strict TypeScript, no `any`, includes all `*.test.ts` and `vitest.config.mts`.
- `npm run lint` (`eslint`) → **exit code 0** — 0 errors, 0 warnings.
- `npm run build` (`next build`) → **exit code 0** — Next.js `16.5.3` production build compiled, type-checked, and prerendered cleanly.

No new manual environment variables, secrets, SQL migrations, or database actions are required for this PR. All code is pure TypeScript/Zod and runs offline.

---

## 6. Next Steps (Subsequent PRs)

1. Implement Server Actions in `src/app/actions/{auth,prestamos,aportes,socios}.ts` consuming these schemas and pure functions, adding their own Vitest suites (mocking Supabase clients) under TDD.
2. Wire Supabase session + `pin_hash` bcrypt verification (or Supabase Auth password verification consistent with PR #1 seed) in `loginWithCedulaAction`, enforcing `requierePin` and `crearLoginSchemaPorRol` on the server.
3. Implement `GET /api/reportes/extracto` PDF statement for `SOCIO`/`ADMIN` (denied to `USUARIO` per `BUSINESS_RULES.md` §5).

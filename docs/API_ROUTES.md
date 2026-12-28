# API Routes & Server Actions — Fondo ITPC

This document defines all backend endpoints and Next.js **Server Actions** for **Fondo ITPC**. All mutations must validate inputs with Zod, enforce integer-only COP amounts, and verify the user's role and permissions via Supabase Auth + RLS.

---

## 1. Authentication (`src/app/actions/auth.ts`)

| Action / Route | Method | Access | Behavior & Rules |
| :--- | :--- | :--- | :--- |
| `checkCedulaAction(identificacion)` | Server Action | Public | Checks if `cédula` exists in `socios` + `perfiles`. Returns `{ exists, requiresPin }` (`true` for `ADMIN`/`SOCIO`, `false` for `USUARIO`). |
| `loginWithCedulaAction(identificacion, pin?)` | Server Action | Public | - If `USUARIO`: logs in with `cédula` only.<br />- If `SOCIO` or `ADMIN`: verifies 4-digit `pin` against `pin_hash` before creating the session.<br />- Redirects to role-specific dashboard. |
| `logoutAction()` | Server Action | Authenticated | Signs out the user and redirects to `/`. |

---

## 2. Loans, Requests & Committee Voting (`src/app/actions/prestamos.ts`)

| Action / Route | Method | Access | Behavior & Rules |
| :--- | :--- | :--- | :--- |
| `getMisPrestamosAction()` | Server Action | All Authenticated | Returns active/pending loans and payment history for the current user's `socio_id`. |
| `getPrestamoDetalleAction(prestamoId)` | Server Action | Owner or `ADMIN` / Committee | Returns loan details, payment breakdown (`abono_capital` + `pago_intereses`), and committee vote progress. |
| `solicitarPrestamoAction(payload)` | Server Action | All Authenticated | Validates `monto_solicitado` (integer > 0) and creates a loan with `estado = 'PENDIENTE_APROBACION'`. |
| `getVotosPendientesAction()` | Server Action | `es_comite` or `ADMIN` | Lists all `PENDIENTE_APROBACION` loans awaiting the current committee member's vote (excluding their own requests). |
| `votarPrestamoAction(prestamoId, voto, comentario?)` | Server Action | `es_comite` | - **Self-Request Guard:** Rejects if `prestamo.socio_id === currentUser.socio_id`.<br />- Inserts vote into `aprobaciones_prestamo` (`APROBADO` or `RECHAZADO`).<br />- **Instant Denial:** If `voto === 'RECHAZADO'`, immediately sets `prestamos.estado = 'RECHAZADO'`.<br />- **Unanimous Check:** If all eligible active committee members voted `APROBADO`, sets `prestamos.estado = 'APROBADO'`. |
| `overridePrestamoRechazadoAction(prestamoId, motivoExcepcion?)` | Server Action | `ADMIN` only | Changes a `RECHAZADO` loan to `APROBADO` and saves optional `motivo_excepcion`. |
| `buscarPersonaPorCedulaAction(identificacion)` | Server Action | `ADMIN` only | Searches `socios` by `cédula`. Returns `{ found, nombre_completo, telefono }` so the form auto-fills or lets the `ADMIN` register a new borrower. |
| `crearYDesembolsarPrestamoAction(payload)` | Server Action | `ADMIN` only | - If `cédula` is not registered, creates `socios` (`es_socio_activo = false`) + `perfiles` (`rol = 'USUARIO'`).<br />- Creates or updates an `APROBADO` loan to `ACTIVO` with `saldo_capital = monto_solicitado`, editable `tasa_interes_mensual` (default `3.00`), and `fecha_desembolso`. |
| `registrarPagoPrestamoAction(payload)` | Server Action | `ADMIN` only | Inserts into `pagos_prestamo` (`abono_capital`, `pago_intereses`, `periodo_interes`). Subtracts `abono_capital` from `prestamos.saldo_capital`. If `saldo_capital === 0`, marks loan as `CANCELADO`. |
| `getHistoricoSolicitudesAction(filtros?)` | Server Action | `ADMIN` only | Returns all historical loan requests across all statuses (`PENDIENTE_APROBACION`, `APROBADO`, `RECHAZADO`, `ACTIVO`, `EN_MORA`, `CANCELADO`). |

---

## 3. Contributions & Cooperative Dashboard (`src/app/actions/aportes.ts`)

| Action / Route | Method | Access | Behavior & Rules |
| :--- | :--- | :--- | :--- |
| `getMisAportesAction()` | Server Action | `SOCIO`, `ADMIN` | Returns the member's contribution history and total accumulated COP. |
| `getResumenCooperativaAction()` | Server Action | `SOCIO`, `ADMIN` | Returns read-only cooperative totals: accumulated contributions, active loan portfolio, earned yields, reserve fund (`fondo_reserva`), and available cash. |
| `registrarAportesMensualesAction(anio, mes, socioIds[])` | Server Action | `ADMIN` only | 1-click checklist mutation: inserts `MENSUAL` contributions (`$150,000 COP` default) for selected active members, preventing duplicate entries for the same `socio_id + anio + mes`. |

---

## 4. Member Management / *Novedades* (`src/app/actions/socios.ts`)

| Action / Route | Method | Access | Behavior & Rules |
| :--- | :--- | :--- | :--- |
| `registrarIngresoSocioAction(payload)` | Server Action | `ADMIN` only | Creates/upgrades member with `es_socio_activo = true`, `rol = 'SOCIO'`, hashed 4-digit PIN, and logs `INGRESO` in `historial_novedades_socios` (`CONTADO` or `CUOTAS_IGUALACION`). |
| `toggleComiteAction(perfilId, esComite)` | Server Action | `ADMIN` only | Updates `perfiles.es_comite` (`true` / `false`). |
| `retirarSocioAction(socioId, observaciones?)` | Server Action | `ADMIN` only | - Calculates `saldo_a_devolver = total_aportes - (capital_pendiente + intereses_pendientes)`.<br />- **Blocked Rule:** If `saldo_a_devolver < 0`, returns an error in Spanish blocking the withdrawal until the debt is paid down.<br />- If `saldo_a_devolver >= 0`, settles active loans, marks `socios.estado = 'RETIRADO'`, and logs `RETIRO` in `historial_novedades_socios`. |

---

## 5. PDF Exports (`src/app/api/reportes/`)

| Endpoint | Method | Access | Behavior & Rules |
| :--- | :--- | :--- | :--- |
| `/api/reportes/extracto` | `GET` | `SOCIO`, `ADMIN` | Generates and streams a downloadable **PDF account statement** (*Extracto de Cuenta*) in Spanish with the member's contributions, active loans, and balances. |
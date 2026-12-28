# Database Schema — Fondo ITPC (Supabase / PostgreSQL)

This document defines the relational database schema, data types, relationships, and Row Level Security (RLS) rules for **Fondo ITPC**. All SQL migrations in `supabase/migrations/` must follow this specification.

---

## 1. Core Conventions

- **Primary Keys:** Use `UUID` with `gen_random_uuid()` by default.
- **Currency (`COP`):** Store all monetary values strictly as `BIGINT` (integer pesos, never `FLOAT` or `DECIMAL`).
- **Interest Rates:** Store percentages as `NUMERIC(5,2)` (e.g., `3.00` for 3%).
- **Timestamps:** Include `created_at TIMESTAMPTZ DEFAULT now()` on every table.
- **Snake Case:** All table and column names use `snake_case` in Spanish to match the domain terminology.

---

## 2. Tables & Columns

### 2.1 `socios`

Stores all cooperative members (`SOCIO`) and external borrowers (`USUARIO`) without a fixed member limit.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique person/member ID |
| `nombre_completo` | `TEXT` | `NOT NULL` | Full name |
| `identificacion` | `TEXT` | `UNIQUE NOT NULL` | National ID (*cédula*), used for login |
| `telefono` | `TEXT` | `NULL` | Contact phone number |
| `email` | `TEXT` | `NULL` | Contact email |
| `es_socio_activo` | `BOOLEAN` | `NOT NULL DEFAULT false` | `true` for cooperative members (`SOCIO`), `false` for external borrowers (`USUARIO`) |
| `estado` | `TEXT` | `NOT NULL DEFAULT 'ACTIVO'` | `'ACTIVO'` or `'RETIRADO'` |
| `fecha_ingreso` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Entry date |
| `fecha_retiro` | `DATE` | `NULL` | Exit date (set when `'RETIRADO'`) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.2 `perfiles`

Links login credentials to a person's role, member record, PIN, and committee flag.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Matches Supabase Auth user ID |
| `socio_id` | `UUID` | `UNIQUE REFERENCES socios(id) ON DELETE SET NULL` | Linked person/member profile |
| `rol` | `TEXT` | `NOT NULL DEFAULT 'USUARIO'` | `'ADMIN'`, `'SOCIO'`, or `'USUARIO'` |
| `pin_hash` | `TEXT` | `NULL` | Hashed 4-digit PIN (required for `'ADMIN'` and `'SOCIO'`; `NULL` for `'USUARIO'`) |
| `es_comite` | `BOOLEAN` | `NOT NULL DEFAULT false` | `true` if member is on the loan committee |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.3 `historial_novedades_socios`

Audits every member entry (*ingreso*) and exit (*retiro* + debt offsetting).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique event ID |
| `socio_id` | `UUID` | `NOT NULL REFERENCES socios(id)` | Member affected |
| `tipo_novedad` | `TEXT` | `NOT NULL` | `'INGRESO'` or `'RETIRO'` |
| `fecha` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Effective date of the event |
| `monto_igualacion_esperado` | `BIGINT` | `NULL` | Target equalization amount at entry (COP) |
| `modalidad_pago` | `TEXT` | `NULL` | `'CONTADO'` or `'CUOTAS_IGUALACION'` |
| `total_aportes_liquidados` | `BIGINT` | `NOT NULL DEFAULT 0` | Accumulated contributions at exit (COP) |
| `deuda_cruzada` | `BIGINT` | `NOT NULL DEFAULT 0` | Loan capital + interest offset at exit (COP) |
| `saldo_a_devolver` | `BIGINT` | `NOT NULL DEFAULT 0` | Net balance (`>= 0` payout). Withdrawals with `saldo_a_devolver < 0` are blocked by business rules. |
| `observaciones` | `TEXT` | `NULL` | Notes or special agreements |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.4 `aportes`

Tracks monthly quotas, equalization installments, and exit settlements for cooperative members (`SOCIO`).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique contribution ID |
| `socio_id` | `UUID` | `NOT NULL REFERENCES socios(id)` | Member making the contribution |
| `anio` | `INTEGER` | `NOT NULL` | Contribution year (e.g., `2026`) |
| `mes` | `INTEGER` | `NOT NULL CHECK (mes BETWEEN 1 AND 12)` | Contribution month (`1`–`12`) |
| `tipo` | `TEXT` | `NOT NULL DEFAULT 'MENSUAL'` | `'MENSUAL'`, `'IGUALACION'`, or `'LIQUIDACION'` |
| `monto` | `BIGINT` | `NOT NULL` | Amount in COP (integer) |
| `fecha_pago` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Payment date |
| `observaciones` | `TEXT` | `NULL` | Optional notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.5 `prestamos`

Tracks loan requests, committee approval status, special overrides, and active loan balances.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique loan ID |
| `socio_id` | `UUID` | `NOT NULL REFERENCES socios(id)` | Requesting/borrowing person (`SOCIO` or `USUARIO`) |
| `monto_solicitado` | `BIGINT` | `NOT NULL CHECK (monto_solicitado > 0)` | Initial loan amount (COP) |
| `saldo_capital` | `BIGINT` | `NOT NULL CHECK (saldo_capital >= 0)` | Remaining principal balance (COP) |
| `tasa_interes_mensual` | `NUMERIC(5,2)` | `NOT NULL DEFAULT 3.00` | Monthly interest rate (%) editable by `ADMIN` |
| `estado` | `TEXT` | `NOT NULL DEFAULT 'PENDIENTE_APROBACION'` | `'PENDIENTE_APROBACION'`, `'APROBADO'`, `'RECHAZADO'`, `'ACTIVO'`, `'EN_MORA'`, `'CANCELADO'` |
| `motivo_solicitud` | `TEXT` | `NULL` | Optional reason provided by requester |
| `motivo_excepcion` | `TEXT` | `NULL` | Optional note when `ADMIN` overrides `'RECHAZADO'` to `'APROBADO'` |
| `fecha_solicitud` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Request timestamp |
| `fecha_desembolso` | `DATE` | `NULL` | Disbursement date (set when `'ACTIVO'`) |
| `observaciones` | `TEXT` | `NULL` | General loan notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.6 `aprobaciones_prestamo`

Tracks individual committee member votes on each loan request.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique vote ID |
| `prestamo_id` | `UUID` | `NOT NULL REFERENCES prestamos(id) ON DELETE CASCADE` | Loan being voted on |
| `comite_perfil_id` | `UUID` | `NOT NULL REFERENCES perfiles(id)` | Committee member casting the vote |
| `voto` | `TEXT` | `NOT NULL` | `'APROBADO'` or `'RECHAZADO'` |
| `comentario` | `TEXT` | `NULL` | Optional vote comment |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Vote timestamp |

- **Unique Constraint:** `UNIQUE (prestamo_id, comite_perfil_id)` — prevents duplicate votes by the same committee member.
- **Self-Request Guard (RLS + Server Action):** A committee member cannot insert a vote where `prestamos.socio_id = perfiles.socio_id`.

---

### 2.7 `pagos_prestamo`

Records every loan payment, separating principal (*abono a capital*) from interest (*pago de intereses*).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique payment ID |
| `prestamo_id` | `UUID` | `NOT NULL REFERENCES prestamos(id)` | Target loan |
| `fecha_pago` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Payment date |
| `abono_capital` | `BIGINT` | `NOT NULL DEFAULT 0 CHECK (abono_capital >= 0)` | Principal paid (COP) |
| `pago_intereses` | `BIGINT` | `NOT NULL DEFAULT 0 CHECK (pago_intereses >= 0)` | Interest paid (COP) |
| `periodo_interes` | `TEXT` | `NULL` | Label for covered period (e.g., `'ENERO 2026'`) |
| `observaciones` | `TEXT` | `NULL` | Optional notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

### 2.8 `fondo_reserva`

Tracks contributions to and uses of the cooperative's reserve fund (`$2,400,000 COP` baseline).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY DEFAULT gen_random_uuid()` | Unique movement ID |
| `socio_id` | `UUID` | `NULL REFERENCES socios(id)` | Associated member (if applicable) |
| `anio` | `INTEGER` | `NOT NULL` | Fiscal year |
| `monto` | `BIGINT` | `NOT NULL` | Amount in COP |
| `tipo_movimiento` | `TEXT` | `NOT NULL` | `'APORTE'`, `'USO'`, or `'AJUSTE'` |
| `fecha` | `DATE` | `NOT NULL DEFAULT CURRENT_DATE` | Movement date |
| `observaciones` | `TEXT` | `NULL` | Optional notes |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Record creation timestamp |

---

## 3. Row Level Security (RLS) Summary

All tables must have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`.

- **`ADMIN` (`rol = 'ADMIN'`):** Full `SELECT`, `INSERT`, `UPDATE`, `DELETE` access across all tables.
- **`USUARIO` (External Borrower, `rol = 'USUARIO'`):**
  - `socios`: `SELECT` only their own row (`id = current_socio_id()`).
  - `prestamos`, `pagos_prestamo`: `SELECT` only rows linked to their own `socio_id`.
  - `prestamos` (`INSERT`): Allowed only when `socio_id = current_socio_id()` and `estado = 'PENDIENTE_APROBACION'`.
- **`SOCIO` (`rol = 'SOCIO'`):**
  - Includes all `USUARIO` permissions, plus:
  - `aportes`, `historial_novedades_socios`: `SELECT` only rows linked to their own `socio_id`.
  - `fondo_reserva` & aggregated cooperative summary views: `SELECT` read-only summary data.
- **Committee (`es_comite = true`):**
  - `prestamos`: `SELECT` loans with `estado = 'PENDIENTE_APROBACION'` (to review requests).
  - `aprobaciones_prestamo`: `SELECT` all votes; `INSERT` only when `comite_perfil_id = auth.uid()` and the loan's `socio_id` is **not** their own `socio_id`.
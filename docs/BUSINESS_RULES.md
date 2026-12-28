# Business Rules — Fondo ITPC (Cooperativa)

This document is the **Single Source of Truth** for all domain logic, calculations, workflows, and permissions in the **Fondo ITPC** platform. All database schemas, Server Actions, and UI components must strictly follow these rules.

---

## 1. Currency & Precision Rules

- All monetary values are in **Colombian Pesos (COP)**.
- Store and calculate all amounts strictly as **integers** (never use JavaScript floating-point numbers for money) to prevent rounding errors.
- Format currency in the UI as `$14.760.000` (or `$14,760,000 COP`).

---

## 2. Member Contributions (*Aportes*)

- **No fixed member limit:** The system must support any number of active and retired members dynamically (currently 12 active members).
- **Historical & Current Monthly Quota:**
  - 2013–2014: `$50,000 COP / month`
  - 2015–2016: `$60,000 COP / month`
  - 2017–2019: `$70,000 COP / month`
  - 2020–2024: `$100,000 COP / month`
  - 2025–2026: `$150,000 COP / month` (current base quota)
- **Current Baseline (2026):** Each of the 12 active members has `$14,760,000 COP` in accumulated contributions (`$177,120,000 COP` total).
- **Reserve Fund (*Fondo de Reserva*):** `$2,400,000 COP` (`$200,000 COP` per active member).

---

## 3. Dynamic Membership: Entries & Exits (*Novedades de Socios*)

Every entry or exit must be recorded in `historial_novedades_socios` for full financial traceability.

### A. New Member Entry (*Ingreso*)

- A new member must match the **current accumulated contribution value** of active members at the time of entry (e.g., `$14,760,000 COP` in 2026).
- The `ADMIN` can register this equalization payment either as:
  1. **Lump sum** (*de contado*), or
  2. **Equalization installment plan** (*cuotas de igualación*).

### B. Member Exit & Debt Offsetting (*Retiro y Cruce de Cuentas*)

When an active member requests to withdraw from the cooperative:

1. Calculate the **Net Settlement Balance** (*Saldo a Devolver*):
   `Saldo a Devolver = Total Aportes Acumulados - (Capital Pendiente Préstamo + Intereses Mora/Vigentes)`
2. **If `Saldo a Devolver >= 0`:** Mark any active loans as settled via offsetting (*cruce de cuentas*), change member status to `RETIRADO`, and record the remaining payout owed to the member.
3. **If `Saldo a Devolver < 0` (Blocked Retirement):** The system **must block the withdrawal** (`RETIRADO` is not allowed). The member cannot leave the cooperative until they pay down enough debt so that their accumulated contributions cover 100% of their pending loan capital and interest.

---

## 4. Loans, Requests & Committee Approval (*Préstamos*)

### A. Loan Status Lifecycle

- `PENDIENTE_APROBACION`: Submitted by a `SOCIO` and waiting for committee votes.
- `APROBADO`: Approved unanimously by the committee (or overridden by the `ADMIN`), ready for disbursement.
- `RECHAZADO`: Denied by at least one committee member.
- `ACTIVO`: Disbursed by the `ADMIN` with a confirmed interest rate and active balance.
- `EN_MORA`: Active loan with overdue payments.
- `CANCELADO`: Fully paid or settled via exit offsetting.

### B. Committee Approval Rules

- **Committee Flag (`es_comite`):** Committee membership is a boolean flag on the member/profile record (not an exclusive role), so a committee member still has full `SOCIO` features.
- **Unanimous Vote Required:** Every active committee member must vote `APROBADO` for a loan request to pass.
- **Self-Request Conflict Rule:** If a committee member requests a loan for themselves, they **cannot vote** on their own request. Unanimous approval requires `APROBADO` from **all other active committee members**.
- **Instant Denial:** If **any** eligible committee member votes `RECHAZADO`, the loan status immediately changes to `RECHAZADO`.
- **Treasurer Special-Case Override:** Only the `ADMIN` (treasurer) can change a loan's status from `RECHAZADO` to `APROBADO` and record an optional description/justification (`motivo_excepcion`) for special cases.

### C. Interest & Payment Breakdown

- **Editable Interest Rate (`tasa_interes_mensual`):**
  - Default rate suggested by the system: **3% monthly**.
  - The `ADMIN` **must be able to edit** this rate freely at disbursement (e.g., `1.5%`, `2%`, `3%`, or special agreements).
- **Payment Breakdown:** Every loan payment must be recorded separately as:
  - **Principal payment** (*Abono a capital*), which reduces the remaining loan balance (`saldo`).
  - **Interest payment** (*Pago de intereses*), which tracks monthly or accumulated interest separately.

---

## 5. Roles & Access Control (RBAC with Supabase RLS)

- **Login Authentication:**
  - **`USUARIO` (External Borrower):** Logs in with **`cédula` only**.
  - **`SOCIO`, `SOCIO + es_comite`, and `ADMIN`:** Log in with **`cédula` + 4-digit PIN**.

| Action / View | `ADMIN` (Treasurer) | `SOCIO` + `es_comite` | `SOCIO` (Member) | `USUARIO` (External Borrower) |
| :--- | :---: | :---: | :---: | :---: |
| Login method | `cédula` + PIN | `cédula` + PIN | `cédula` + PIN | `cédula` only |
| View own active loans, loan details & approval vote progress | Yes | Yes | Yes | Yes |
| Submit a new loan request | Yes | Yes | Yes | Yes |
| View own monthly contribution history & download PDF statement | Yes | Yes | Yes | No |
| View general cooperative dashboard (portfolio, yields, reserve fund) | Yes | Yes (Read-only) | Yes (Read-only) | No |
| Vote (`APROBADO` / `RECHAZADO`) on other members' loan requests | Only if `es_comite` | Yes | No | No |
| Override a `RECHAZADO` loan to `APROBADO` (with optional note) | Yes | No | No | No |
| Create/disburse loans (auto-fill or register borrower by `cédula`), edit interest rates & record payments | Yes | No | No | No |
| View full historic loan requests | Yes | No | No | No |
| View other members' private personal details | Yes | No | No | No |
| Add, edit, or retire members (*novedades*, blocked if `Saldo a Devolver < 0`) | Yes | No | No | No |
| Record monthly contributions (1-click checklist) | Yes | No | No | No |
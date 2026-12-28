# Features & User Flows — Fondo ITPC

This document defines all user roles, screens, and functional requirements for **Fondo ITPC**.

---

## 1. Global UI & Technical Standards

- **Language:** 100% in **Spanish** (all views, labels, messages, and buttons).
- **Responsive Design:** Mobile-first, fully usable on phones, tablets, and desktop screens.
- **Best Practices:** Clean architecture, strict TypeScript, integer-only COP currency handling, and Supabase RLS enforcement.

---

## 2. Authentication & Login Flow

- **Home Page (`/`):** Displays a clean login screen requesting the user's **`cédula`** (User ID).
- **Two-Tier Security:**
  - **`USUARIO` (External Borrower):** Logs in with **`cédula` only** (if registered by the `ADMIN` or requesting a loan).
  - **`SOCIO`, `SOCIO + Comité`, and `ADMIN` (Treasurer):** After entering their `cédula`, the system prompts for a **4-digit PIN / password** before granting access.
- **Role-Based Home Redirect:** Immediately after login, the user lands on the home view tailored to their role.

---

## 3. Features by User Role

### A. `USUARIO` (Regular User / External Borrower)

1. **Mis Préstamos Activos:** List of their own active loans and current balances.
2. **Detalle del Préstamo:** View principal balance, monthly interest rate, and payment history (principal vs. interest).
3. **Solicitar Nuevo Préstamo:** Form to submit a loan request (`PENDIENTE_APROBACION`) and view approval status.

### B. `SOCIO` (Cooperative Member)

Includes all `USUARIO` features (1–3), plus:

4. **Historial de Aportes Mensuales:** View their personal contribution history (2013–2026) and download a **PDF account statement** (*extracto*).
5. **Estado General y Rendimientos de la Cooperativa:** Read-only dashboard showing total accumulated contributions, total active loan portfolio, earned yields, reserve fund (`Fondo de Reserva`), and available cash.

### C. `SOCIO` + `es_comite` (Committee Member)

Includes all `SOCIO` features (1–5), plus:

6. **Votos Pendientes de Préstamos:** Dedicated queue of `PENDIENTE_APROBACION` loan requests to vote **`APROBADO`** or **`RECHAZADO`** (excluding their own loan requests).

### D. `ADMIN` (Treasurer)

Includes all Committee Member features (1–6), plus:

7. **Crear Préstamos (Directo / Desembolso):**
   - Search borrower by `cédula`. If registered, auto-fill **name and phone**; if not registered, allow registering `cédula`, **nombre**, and **teléfono** on the spot.
   - Disburse `APROBADO` requests into `ACTIVO` loans with an **editable monthly interest rate** (3% default).
8. **Detalle Completo de Cualquier Préstamo:** View full borrower info, vote logs, payment history, and overdue status (`EN_MORA`).
9. **Registrar Abonos / Pagos a Préstamos:** Record payments split into **Abono a capital** and **Pago de intereses**.
10. **Histórico de Solicitudes y Excepciones:** View all past loan requests (`APROBADO`, `RECHAZADO`, `ACTIVO`, `CANCELADO`) and **override a `RECHAZADO` loan to `APROBADO`** with an optional justification note (`motivo_excepcion`).
11. **Registro de Aportes Mensuales (Checklist en 1 Clic):** Only the `ADMIN` can register monthly `$150,000 COP` contributions for active members.
12. **Gestión de Socios (*Novedades*):**
    - Add new members with lump-sum or installment equalization.
    - Toggle the `es_comite` flag.
    - **Retire a member (`RETIRADO`):** Automatically cross-check total contributions against pending debt. **If `Total Aportes < Deuda Pendiente`, the system must block the retirement** until the debt is paid down.
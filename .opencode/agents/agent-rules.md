# Global Agent Rules & TDD Workflow

All agents (`db-agent`, `domain-agent`, `ui-agent`) must obey these rules without exception.

---

## 1. Test-Driven Development (TDD) — Mandatory

Follow the **Red → Green → Refactor** cycle for all business logic, calculations, and Server Actions:

1. **Red:** Write a failing unit or integration test first (using **Vitest**) that covers the exact rule from `docs/BUSINESS_RULES.md` (including edge cases like blocked withdrawals, committee self-vote prevention, and integer COP math).
2. **Green:** Write the minimum clean TypeScript code needed to make the test pass.
3. **Refactor:** Improve readability and types while keeping all tests green.

- **Never** mark a feature complete without passing tests.

---

## 2. Language, Currency & TypeScript Standards

- **Strict TypeScript:** Never use `any`. Define explicit interfaces and Zod schemas for all inputs and outputs.
- **Integer-Only Currency (COP):** Store, pass, and calculate all Colombian Peso amounts strictly as integers (`number` representing whole pesos, `BIGINT` in PostgreSQL). Never use floating-point division/multiplication without explicit integer rounding rules.
- **100% Spanish UI:** Every visible label, button, error message, toast, and PDF text must be written in clear **Spanish**.
- **Responsive Mobile-First UI:** Every page and table must work cleanly on mobile phones and desktop screens.

---

## 3. Security & Architecture

- **No Secrets in Client Code:** Never expose `SUPABASE_SERVICE_ROLE_KEY` in client components.
- **Defense in Depth:** Enforce role permissions both in **Supabase RLS** and inside every **Next.js Server Action**.
- **No Unapproved Dependencies:** Do not install paid services or external databases. Stay within Next.js, Supabase, Vercel, and standard open-source libraries (e.g., `zod`, `lucide-react`, `vitest`).
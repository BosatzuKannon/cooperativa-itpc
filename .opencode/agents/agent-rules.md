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

---

## 4. Git & Pull Request Workflow (Mandatory)

All features and fixes must be delivered through feature branches and Pull Requests—**never** commit or push directly to `main`:

1. **Create a Feature Branch:** Always start from an up-to-date `main` branch and create a descriptive branch:
   - `feat/<short-name>` for new features (e.g., `feat/initial-schema`, `feat/login-cedula`, `feat/loan-committee`)
   - `fix/<short-name>` for bug fixes
   - `chore/<short-name>` for configuration or documentation updates
2. **Document Reasoning & Decisions Before Committing:** Before creating the commit(s) for a feature or fix, create a Markdown file in `docs/decisions/<branch-name>.md` (e.g., `docs/decisions/feat-initial-schema.md`) explaining:
   - **Context & Goal:** What was requested and which docs/rules apply.
   - **Reasoning:** How you analyzed the problem and broke down the solution.
   - **Decisions Made:** Key technical or architectural choices and *why* you chose them over other alternatives.
   - **Edge Cases & Tests:** Which edge cases were covered (TDD) and any assumptions made.
3. **Verify Before Committing:** Run all unit tests (`npm test` / Vitest), type checks (`npx tsc --noEmit`), and build checks (`npm run build`) to confirm everything passes.
4. **Small, Focused Commits:** Write clear Conventional Commits (e.g., `feat: add loan approval voting logic`, `docs: add decision log for initial schema`).
5. **Open a Pull Request:** Push the branch to `origin` and open a Pull Request against `main` using `gh pr create` with a clear summary of:
   - What was built and which docs/rules it satisfies
   - Link/reference to `docs/decisions/<branch-name>.md`
   - Which tests were added or updated
   - Any manual steps needed (e.g., running a Supabase migration)
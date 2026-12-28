# AGENTS.md — Fondo ITPC (Cooperativa)

Welcome, AI Agents. This repository is the **Fondo ITPC** cooperative accounting and loan management platform built with **Next.js (App Router, TypeScript, Tailwind CSS)**, **Supabase (PostgreSQL + RLS)**, and **Vercel** under a **$0 USD** infrastructure constraint.

---

## 1. Mandatory Reading (Single Source of Truth)

Before writing any SQL, TypeScript, or UI code, you **must** read and follow:

1. `docs/BUSINESS_RULES.md` — Financial formulas, COP integer rules, committee voting, and blocked retirement rules.
2. `docs/DATABASE_SCHEMA.md` — PostgreSQL tables, column types, and Supabase RLS policies.
3. `docs/FEATURES.md` — Role-based screens, login flow, and 100% Spanish UI requirements.
4. `docs/API_ROUTES.md` — Server Actions, Route Handlers, and permission checks.
5. `.opencode/agents/agent-rules.md` — Strict coding, security, and **TDD** standards.

---

## 2. Specialized Agents

- **Database & RLS:** `.opencode/agents/db-agent.md`
- **Domain Logic & Server Actions:** `.opencode/agents/domain-agent.md`
- **Frontend & Accessibility:** `.opencode/agents/ui-agent.md`
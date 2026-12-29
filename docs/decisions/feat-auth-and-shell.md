# Decision Log — `feat/auth-and-shell` (PR #3: Cédula + PIN Authentication & Role-Based Navigation Shell)

## 1. Context & Goal

Implement two-tier authentication (**cédula + 4-digit PIN** for `SOCIO`/`ADMIN`, **cédula-only** for `USUARIO`) backed by Supabase Auth sessions, Server Actions with 100% Spanish errors, a Next.js 16 `proxy.ts` for session refresh and route protection, and a responsive role-based navigation shell with starter dashboards for `USUARIO`, `SOCIO`, `SOCIO + es_comite`, and `ADMIN`, with working logout.

### Sources read and applied
- `AGENTS.md` and `.opencode/AGENTS.md`
- `.opencode/agents/agent-rules.md` (mandatory Red → Green → Refactor TDD, strict TypeScript without `any`, 100% Spanish UI/errors, no service-role secrets in client code, defense in depth in Server Actions and routes, $0 open-source dependencies, feature-branch + Conventional Commits + PR workflow, decision log before commits)
- `.opencode/agents/ui-agent.md` (cédula first at `/`, PIN only for `SOCIO`/`ADMIN`, role-specific views, mobile-first, Spanish)
- `docs/BUSINESS_RULES.md` (§5 RBAC matrix: `USUARIO` only sees own loans and requests loans, cannot vote; `SOCIO` sees own aportes/loans/summary; voting requires `es_comite`; `ADMIN` permissions and committee-only vote rule)
- `docs/API_ROUTES.md` (`checkCedulaAction` → `{ exists, requiresPin }`, `loginWithCedulaAction`, `logoutAction`, `getResumenCooperativaAction` scope)
- `docs/FEATURES.md` (login flow and features 1–3 for `USUARIO`, 1–5 for `SOCIO`, 1–6 for `SOCIO + es_comite`, 1–12 for `ADMIN`)
- `docs/DATABASE_SCHEMA.md`, `supabase/migrations/20261229120000_initial_schema.sql` (RLS grants/revokes on lines 288–309, `perfiles` columns `id`, `socio_id`, `rol`, `pin_hash`, `es_comite`, `socios.identificacion`), and `supabase/seed.sql` (synthetic `.local` emails in `auth.users`, `$2a$` bcrypt PIN hashes for PIN `1234`, `USUARIO` with `pin_hash = NULL`)
- Installed framework/package documentation: `node_modules/next/dist/docs/` (`proxy.md`, `cookies.md`, `authentication-with-cache-components.md`, `cacheComponents.md`, `redirect.md`, `use-server.md`, `instant-navigation.md`) and `@supabase/ssr` `createServerClient` + `auth-js` `verifyOtp` implementation (`VerifyTokenHashParams` accepts `type: "magiclink"`).

### Deliverables
- Branch `feat/auth-and-shell` (from up-to-date `origin/main` at `2fbafe7`, which includes merged PR #2).
- Dependencies: `bcryptjs@^3.0.3`, `server-only@^0.0.1` (both $0 open-source runtime dependencies; no dev/test packages added).
- Supabase helpers: `src/lib/supabase/{config,client,server,admin}.ts` plus proxy logic inside `src/proxy.ts`.
- Auth Server Actions and pure logic: `src/app/actions/auth.ts`, `src/lib/auth/{types,navigation,route-access,login-flow,session}.ts`.
- UI: `src/components/auth/login-form.tsx`, `src/components/layout/{app-shell,panel-dashboard}.tsx`, updated `src/app/{layout,page}.tsx` and `globals.css`, route-group `src/app/(panel)/` layout and `usuario`, `socio`, `comite`, `admin` pages.
- Next.js 16 proxy: `src/proxy.ts` with static `config.matcher`.
- This decision log and Vitest suites across `src/lib/...`, `src/components/...`, `src/app/actions/...`, `src/app/(panel)/role-pages.test.ts`, and `src/proxy.test.ts`.

---

## 2. Reasoning

1. **Decouple PIN credential verification from Supabase Auth session issuance:** Supabase GoTrue authenticates with password, OTP, or magiclink — not a custom 4-digit PIN column (`perfiles.pin_hash`). The database already stores `pin_hash` in `perfiles` and synthetic emails (`.local` domain) in `auth.users`. Therefore the Server Action verifies `pin_hash` with `bcrypt.compare` on the server, then exchanges identity for a real Supabase session using the admin magiclink token-hash flow (`generateLink` → `verifyOtp`) on the user's cookie-aware SSR client, producing standard HTTP-only session cookies compatible with Supabase SSR, RLS (`auth.uid()`), proxy refresh, and sign-out.
2. **Public pre-login lookups must use the admin client because `anon` has no table grants:** The merged migration revokes all table privileges from `anon` (`REVOKE ALL ... FROM anon`). Calling `supabase.from('socios')` from an unauthenticated SSR client would fail with permission denied. `createAdminSupabaseClient()` (service role, lazy) is used only inside Server Actions for the minimal lookup (`socios.id` by `identificacion`, then `perfiles` by `socio_id`) and admin auth link generation — never in client components and never in proxy/session RLS reads.
3. **Defense in depth at every layer:**
   - `proxy.ts`: verifies `supabase.auth.getUser()`, loads `rol`/`es_comite` from `perfiles` using the user's own RLS-scoped SSR client, refreshes cookies, and redirects disallowed requests via pure `resolverAccesoRuta`.
   - Protected `(panel)/layout.tsx` and each role `page.tsx`: re-verify session and role on the server via `requerirSesion` / `requerirRolParaRuta` (so direct navigation, prefetch bypass, or disabled JS edge cases never leak unauthorized views).
   - Server Actions: re-validate `cedulaSchema` and `pinSchema` with Zod (Spanish messages) and enforce `requierePin(rol)` on the server — client step skipping cannot bypass PIN checks for `SOCIO`/`ADMIN`.
   - Supabase RLS: unchanged and still governs every authenticated query once the session is established.
4. **Pure logic separated from React rendering for deterministic TDD:** Step decisions after `checkCedulaAction` live in `src/lib/auth/login-flow.ts` (`interpretarResultadoCedula`, `esPinValidoIngreso`); role/home/route/section rules live in `src/lib/auth/navigation.ts` and `route-access.ts`. UI components consume these helpers so every rule is unit-tested without a browser DOM.

---

## 3. Decisions Made

### A. `bcryptjs` and `server-only` packages
- **`bcryptjs@^3.0.3`:** Pure JavaScript bcrypt implementation (no native `node-gyp`/C++ build step on Windows or Linux CI), $0 MIT, ships its own TypeScript types (`v3` includes `.d.ts` exports and named `hash`/`compare`/`hashSync`), verifies both `$2a$` (seed format) and `$2b$` hashes. Chosen over native `bcrypt` to avoid platform build fragility on developer machines and Vercel. Verified in tests that `compare` accepts `$2a$` hashes and ignores timing-unsafe plain string comparison.
- **`server-only@^0.0.1`:** Imported at the top of `src/lib/supabase/server.ts`, `src/lib/supabase/admin.ts`, and `src/lib/auth/session.ts`. If any client component imports them (even transitively, which Next's bundler would otherwise sometimes allow for types/functions), the build fails immediately. Vitest suites mock `"server-only"` with an empty module because Vitest runs in the `node` environment rather than Next's `react-server` export condition.

### B. Service-role isolation and lazy `createAdminSupabaseClient`
- `src/lib/supabase/admin.ts` creates a `createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })` **inside** the function call (not at module top level), reads `SUPABASE_SERVICE_ROLE_KEY` lazily, and never persists an admin session (prevents admin token overwriting user cookie storage).
- Never imported by `proxy.ts`, `client.ts`, client components, or `session.ts`.
- `src/lib/supabase/config.ts` (`obtenerConfigSupabasePublica`) validates `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` at call time with a Spanish error rather than throwing during module import, so `next build` never evaluates network/secret requirements while collecting page data.

### C. Magiclink `token_hash` exchange for PIN-verified sessions
- Flow inside `loginWithCedulaAction`:
  1. Validate `identificacion` with `cedulaSchema`.
  2. Look up `socios` → `perfiles` via admin client (narrowing rows from `unknown`/typed records with `esObjeto` and `esRolUsuario`, never `any`).
  3. If `requierePin(perfil.rol)` (`SOCIO`/`ADMIN`): validate `pinSchema`, require non-null `pinHash` (clear Spanish error if unconfigured so admin can reset), and `bcryptjs.compare(pin, pinHash)`. `USUARIO` skips PIN verification entirely (`pin_hash` is `NULL`).
  4. `admin.auth.admin.getUserById(perfil.id)` → get `email`.
  5. `admin.auth.admin.generateLink({ type: "magiclink", email })` (server-side generation — sends no email) → read `linkData.properties.hashed_token`, verifying `linkData.user.id === perfil.id` when present.
  6. `supabase = await createServerSupabaseClient()` (cookie-based SSR client) → `supabase.auth.verifyOtp({ token_hash: hashedToken, type: "magiclink" })`. Internally `verifyOtp` POSTs `/verify`, saves the session in memory, emits `SIGNED_IN`, and `@supabase/ssr`'s storage adapter calls `setAll` with `access_token`/`refresh_token` cookies — writing them via Next's mutable `cookies()` inside the Server Action response.
  7. Guard `otpData.session` and `otpData.user` presence and `otpData.user.id === perfil.id` (if mismatched, `signOut()` and return Spanish error).
  8. Compute `destino` outside `try/catch` and call `redirect(destino)` **outside** the `try/catch` so `redirect`'s internal `NEXT_REDIRECT` exception is never swallowed by `catch`. Same rule in `logoutAction` (`signOut` attempted best-effort, then `redirect("/")` outside `try/catch`).
- **Trade-offs documented:**
  - `generateLink` + `verifyOtp` uses GoTrue's supported admin flow (no email delivery, works with `.local` synthetic addresses). Alternatives considered: setting passwords in `auth.users` to bcrypt PINs (rejected — couples DB trigger passwords with PIN reset and exposes 4-digit password brute force on public GoTrue `/token` endpoint without our PIN logic) or a custom cookie session (rejected — bypasses Supabase RLS `auth.uid()`).
  - **Brute-force/rate limiting:** custom per-IP/per-cédula attempt throttling is not added in this PR (`BUSINESS_RULES.md` does not specify an attempt lockout rule). Protection relies on 4-digit length validation, bcrypt verification cost, non-disclosure of `pin_hash`, and Supabase GoTrue platform rate limits on `/verify` and admin endpoints. Dedicated login-attempt rate limiting is listed in §6 as hardening work.

### D. Canonical non-overlapping role routes
`obtenerRutaInicioPorRol` (where a user is sent by default and redirected to on unauthorized access) and `puedeAccederRuta` (which URLs a role may view) are defined explicitly:
- `USUARIO`: home `/usuario`; `puedeAccederRuta` allows only `/` (public, redirected away when logged in) and `/usuario` (and `/usuario/...` segment-safe children).
- `SOCIO` with `es_comite = false`: home `/socio`; may access `/socio` only.
- `SOCIO` with `es_comite = true`: home `/comite`; may access `/comite` only via protected routes (`/socio` is reserved for non-committee socios to keep routes canonical and non-overlapping). The `/comite` dashboard **includes all `SOCIO` sections** (`Mis Préstamos`, `Solicitar Préstamo`, `Mis Aportes`, `La Cooperativa`) plus `Votos Pendientes`, so committee socios never lose regular `SOCIO` features.
- `ADMIN` (regardless of `es_comite`): home `/admin`, may access `/admin`. May also access `/comite` **iff `es_comite === true`** because `BUSINESS_RULES.md` §5 grants `ADMIN` voting rights only when `es_comite` is true (`puedeVotarPrestamo(rol, esComite)`). If an `ADMIN` without `es_comite` visits `/comite`, both proxy and page redirect them to `/admin`.
- Route prefix matching is segment-safe (`pathname === base || pathname.startsWith(base + "/")`), and default fallback is deny (`false`) for unknown protected paths in `puedeAccederRuta`.
- `obtenerNavegacionPorRol` produces `{ etiqueta, href }` items using Spanish labels and `${base}#${seccion.id}` fragment links to each starter section; `AppShell` highlights only exact pathname matches so fragment links do not all appear active simultaneously.

### E. Next.js 16 `src/proxy.ts` and cookie/header preservation
- Next 16 deprecated `middleware.ts` in favor of `proxy.ts` exporting `proxy(request: NextRequest)` and static `config` (verified in local Next 16.5.3 docs and confirmed by build output `ƒ Proxy (Middleware)`). No `export const runtime` is set (Node is default; `runtime` export is unsupported with `cacheComponents`).
- Uses `createServerClient` from `@supabase/ssr` with `getAll`/`setAll` cookie methods (`get`/`set`/`remove` are deprecated in `@supabase/ssr` 0.12.x). `setAll` collects refreshed cookies (forwarded into `request.cookies` for downstream RLS fetches) and `@supabase/ssr` no-store `Cache-Control` headers. `construirRespuesta(destino?)` applies all collected cookies and headers to **both** `NextResponse.next({ request })` and `NextResponse.redirect(...)` responses so refreshed sessions are never lost on redirects.
- Profile lookup in proxy uses the same SSR client (RLS `perfiles` read policy `id = auth.uid()`), not the admin client.
- Static `config.matcher` excludes `_next/static`, `_next/image`, `favicon.ico`, and static image extensions so static assets skip auth checks.
- If public Supabase env vars are missing/misconfigured, protected routes fail closed by redirecting to `/` rather than serving a protected page.

### F. `cacheComponents` / `partialPrefetching` compatibility
- `next.config.ts` enables `cacheComponents: true` and `partialPrefetching: true` (Next 16 prerender validation rejects uncached `cookies()`/`getUser()` reads outside `<Suspense>` unless opted out per segment).
- Per Next 16 documentation (`export const instant = false`), `src/app/(panel)/layout.tsx` and each role `page.tsx` (`/usuario`, `/socio`, `/comite`, `/admin`) explicitly export `instant = false`, making them dynamic on-demand routes that are allowed to read session cookies during server rendering (`ƒ` in build output).
- Root `/` (`src/app/page.tsx`) does **not** call `cookies()` or Supabase: it renders a statically prerendered branded login shell containing the client `<LoginForm />` (`○ /` static in build). Already-authenticated users visiting `/` are redirected to their canonical role home by `proxy.ts`.

### G. Zod schemas, `"use server"` exports, and return shapes
- Reuses PR #2's `cedulaSchema` and `pinSchema` (`src/lib/validations/auth.ts` / `common.ts`) so Zod validation messages are guaranteed Spanish and identical across client and server, plus pure helpers `requierePin`, `puedeVerResumenCooperativa`, `puedeVotarPrestamo` from `src/lib/calculations.ts`.
- Shared TypeScript interfaces `CheckCedulaResult` (`{ exists, requiresPin, error? }`) and `LoginActionResult` (`{ error? }`) live in `src/lib/auth/types.ts` and are re-exported from `src/app/actions/auth.ts` via `export type` (type-only exports are erased and valid in `"use server"` files; only async functions are value exports). `logoutAction` is typed `Promise<never>` because `redirect` returns `never`.
- `checkCedulaAction` never returns `pin_hash`, role strings that would enumerate more than `requiresPin` already implies, or raw Supabase errors. On invalid format, non-existent cédula, or DB error it returns `{ exists: false, requiresPin: false }` (plus Spanish `error` when appropriate).

### H. UI design, accessibility, and honest starter scope
- **100% Spanish visible text:** labels (`Número de cédula`, `PIN de 4 dígitos`), buttons (`Continuar`, `Ingresar al fondo`, `Cambiar número de cédula`, `Cerrar sesión`), placeholders, loading states (`Verificando...`), badges (`Administrador`, `Socio del Comité`, `Socio`, `Usuario`), and every error message. `lang="es"` and Spanish `<title>`/`<meta description>` set in `src/app/layout.tsx`.
- **Mobile-first responsive shell:** collapsible mobile menu button (`Menu`/`X` Lucide icons, `aria-expanded`, `aria-controls`, Spanish `aria-label`), desktop persistent sidebar (`md:` breakpoint), role badge, user full name, `<nav aria-label="Navegación principal">`, and logout `<form action={logoutAction}>` with `type="submit"` button (`LogOut` icon). Works without client JS for logout (server action form POST).
- **Accessible two-step form:**
  - Digits-only filtering (`valor.replace(/\D/g, "")`), `maxLength`, `inputMode="numeric"`, `autoComplete="username"` on cédula and `autoComplete="current-password"` on PIN (WCAG password-manager/2FA compatibility; PIN input uses `type="password"` so digits aren't shoulder-surfed, while remaining numeric-keyboard friendly).
  - `useTransition` for `isPending` disabling inputs/buttons and showing `Verificando...`.
  - PIN input focused via `useRef` + `useEffect` when advancing to step 2 (avoids JSX `autoFocus` lint warnings).
  - Errors rendered in `<div role="alert">` with `aria-invalid` on the active field and cleared on edit/back.
  - Demo seed credentials are **not** printed or hinted in the UI (documented only in PR manual-test instructions).
- **Starter dashboard cards without fake data or broken buttons:** `PanelDashboard` maps `obtenerSeccionesPorRol` into accessible `<article id={seccion.id}>` cards (`scroll-mt-24` for anchor navigation) showing each module's real Spanish title and description plus an honest `Vista inicial` badge (`Detalle interactivo próximamente`). No fabricated balances, no non-working action buttons, and **no PDF extracto link yet** (it will be added only when `GET /api/reportes/extracto` exists).

### I. `socios.estado` (`RETIRADO`) assumption
- `socios.estado` (`ACTIVO`/`RETIRADO`) is not checked in `buscarSocioYPerfil` during this PR: PR #1's RLS policies restrict `socios`/`perfiles` visibility via `auth.uid()` and `estado` handling belongs to the retirement workflow (`retirarSocioAction`, where active loans and profile access are settled). If product requires retired socios to be blocked from logging in immediately, adding `estado === 'ACTIVO'` guard (or disabling the `auth.users` account during `retirarSocioAction`) is a small follow-up in the `novedades-socios` PR. This assumption is explicitly documented here.

---

## 4. Edge Cases & Tests (TDD Evidence)

### TDD Cycle 1 — Auth domain rules, route decisions, Supabase clients, session, and Server Actions
- **Red:** Wrote 5 test files first (`src/lib/auth/navigation.test.ts`, `src/lib/auth/route-access.test.ts`, `src/lib/supabase/supabase.test.ts`, `src/lib/auth/session.test.ts`, `src/app/actions/auth.test.ts`) and ran `npm test` before implementing any module. Result: **5 failed suites** (`Cannot find module` for missing implementation files) while all **100 pre-existing PR #2 tests passed**.
- **Green:** Implemented `src/lib/auth/{types,navigation,route-access,session}.ts`, `src/lib/supabase/{config,client,server,admin}.ts`, and `src/app/actions/auth.ts`. Result: **11 test files passed, 191/191 tests passed** on first Green run; `npx next typegen` and `npx tsc --noEmit` exited 0.

### TDD Cycle 2 — Two-step login flow/UI, role shell & dashboards, role pages, and `proxy.ts`
- **Red:** Wrote 6 test suites first (`src/lib/auth/login-flow.test.ts`, `src/components/auth/login-form.test.ts`, `src/components/layout/app-shell.test.ts`, `src/components/layout/panel-dashboard.test.ts`, `src/app/(panel)/role-pages.test.ts`, `src/proxy.test.ts`) and ran `npm test`. Result: **6 failed suites** (`Cannot find module` for missing modules), **191 tests still passing**.
- **Green:** Implemented `login-flow.ts`, `LoginForm`, `AppShell`, `PanelDashboard`, `(panel)` layout and 4 role pages, `src/proxy.ts`, and Spanish root layout/home/globals. First run: **216/217 passing**; the single failure was in our own test assertion (a regex `/Password|Sign in|Login|Username/i` matched the standard HTML attribute `autoComplete="username"` rather than visible text). Refined the test to strip HTML tags when asserting absence of English visible text and to assert `id="pin"` and `type="password"` are absent on step 1. Re-ran: **17 test files passed, 217/217 tests passed**.

### Refactor (kept green)
- Removed inline comments from `auth.ts` `catch` blocks replacing them with non-empty `.catch(() => undefined)` / `.catch(() => null)` chains so intent stays explicit without violating code-comment and `no-empty` lint rules.
- Re-verified `next typegen`, `tsc --noEmit`, `eslint`, and `npm test` after refactor: all exit code 0.

### Edge cases explicitly covered by automated tests
- **Role homes & access matrix:** `USUARIO`, `SOCIO` (`es_comite` false/true), `ADMIN` (`es_comite` false/true); segment-safe matching (`/admin` vs `/admin2`); unknown protected routes default deny; `ADMIN` without `es_comite` denied `/comite`; `SOCIO` committee member routed canonically to `/comite` with full SOCIO + committee menu items, non-committee `SOCIO` only `/socio`, `USUARIO` never sees admin/socio/comite links.
- **Route decision helper & page guards:** unauthenticated protected → `/`; authenticated visiting `/` → role home; logged-in user with `rol: null` on protected route → `/`; cross-role visits redirected to own canonical home; `puedeAccederRuta` allows; each of the 4 pages calls `requerirRolParaRuta` with its exact pathname and renders role-appropriate sections (and never unauthorized section IDs).
- **Cédula & PIN Server Actions:**
  - Invalid cédula format (letters, <5, >15 digits, punctuation) rejected with Spanish Zod message without calling Supabase.
  - Non-existent cédula returns `exists: false`, never exposes profile internals.
  - `checkCedulaAction` returns `requiresPin: true` for `SOCIO`/`ADMIN` and `false` for `USUARIO`; response contains no `pin_hash` key.
  - `loginWithCedulaAction` for `USUARIO` succeeds without PIN (`loginWithCedulaAction(cedula)`), redirecting to `/usuario`.
  - `SOCIO`/`ADMIN` rejected when PIN is missing, wrong length, non-numeric, or wrong bcrypt value; correct `$2a$` bcrypt PIN accepted; account with `pin_hash = null` on a PIN role gets Spanish configuration error rather than bypass.
  - `generateLink` error or missing `hashed_token` returns Spanish error without redirecting; `verifyOtp` error or missing session returns Spanish error; mismatched `otpData.user.id` signs out and rejects.
  - `redirect` target is role canonical home (`/admin`, `/comite` for committee `SOCIO`, `/socio` for non-committee `SOCIO`, `/usuario`).
  - `logoutAction` calls `supabase.auth.signOut()` and redirects `/` even when `signOut` throws/rejects.
- **Supabase helpers:** missing `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` throws clear Spanish error naming the variable; missing `SUPABASE_SERVICE_ROLE_KEY` throws lazily only when `createAdminSupabaseClient()` is called; `admin` client uses `persistSession: false` and `autoRefreshToken: false`; server client passes cookies via `getAll`/`setAll`.
- **Session helpers:** `obtenerSesionActual` returns `null` when `getUser` errors/no user, `perfiles` row missing/error, invalid `rol`, or DB throws; falls back to `"Usuario"` name when `socios` row name missing; `requerirSesion` redirects `/` on null; `requerirRolParaRuta` redirects to canonical home on wrong role.
- **Login flow & UI rendering:** `USUARIO` (`requiresPin: false`) goes straight to login, `SOCIO`/`ADMIN` (`requiresPin: true`) to PIN step, not-found/validation error shows Spanish message; PIN validator accepts only 4 digits; SSR HTML checks confirm initial render has cédula input only, Spanish labels/placeholders/buttons, `inputMode="numeric"`, `autoComplete="username"`, no password/PIN input and no `requiresPin`/`pin_hash`/`SUPABASE` strings.
- **Proxy (`src/proxy.test.ts`):** static `matcher` configured; unauthenticated `/admin` → 307 to `/` while `/` allowed; authenticated `ADMIN` on `/` → `/admin`; `USUARIO` on `/admin` → `/usuario`; non-committee `SOCIO` on `/comite` → `/socio`; committee `SOCIO` allowed on `/comite`; authenticated user missing `perfiles` row redirected to `/` from `/admin`; refreshed cookies and `Cache-Control: private, no-store` headers applied onto returned `NextResponse` (including redirects by implementation).

---

## 5. Verification & Tests (run before committing)

All commands executed on branch `feat/auth-and-shell`:
- `npm test` (`vitest run`) → **exit code 0** — **17 test files passed, 217/217 tests passed** (100 pre-existing PR #2 tests + 117 new tests).
- `npx next typegen` → **exit code 0** — route types generated successfully.
- `npx tsc --noEmit` → **exit code 0** — strict TypeScript, zero `any`.
- `npm run lint` (`eslint`) → **exit code 0** — 0 errors, 0 warnings.
- `npm run build` (`next build` with `.env.local`) → **exit code 0** — Next.js `16.5.3` production build succeeded:
  - `○ /` (Static), `○ /_not-found` (Static)
  - `ƒ /admin`, `ƒ /comite`, `ƒ /socio`, `ƒ /usuario` (Dynamic server-rendered on demand)
  - `ƒ Proxy (Middleware)` recognized from `src/proxy.ts`.
- CI-equivalent build (`SUPABASE_SERVICE_ROLE_KEY` absent and `.env.local` temporarily moved aside inside a `try/finally` PowerShell block with only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` exported, `.env.local` verified restored afterwards) → **exit code 0**, identical static/dynamic route output.

### Manual test instructions (after setting env vars)
Requires `.env.local` (and Vercel/GitHub environment variables) to have `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and server-only **`SUPABASE_SERVICE_ROLE_KEY`** (must be added to Vercel Project Settings → Environment Variables if not already present; never prefix it with `NEXT_PUBLIC_`).

Seed demo users (`supabase/seed.sql`, PIN `1234` for accounts with PIN):
- `1000000001` — `ADMIN` with `es_comite = true`, PIN `1234` → lands on `/admin` (sees admin sections + Votos Pendientes).
- `1000000002` or `1000000003` — `SOCIO` with `es_comite = true`, PIN `1234` → lands on `/comite` (SOCIO sections + Votos Pendientes).
- `1000000004` through `1000000012` — `SOCIO` without committee (`es_comite = false`), PIN `1234` → lands on `/socio` (no Votos Pendientes, cannot open `/comite` or `/admin`).
- `1000000099` — `USUARIO` (`pin_hash NULL`) → cédula only, no PIN prompt → lands on `/usuario` (only Mis Préstamos y Solicitar Préstamo; cannot open `/socio`, `/comite`, or `/admin`).

Manual checks: verify cédula-only step, wrong PIN Spanish alert, cédula-only direct login for `1000000099`, direct URL navigation blocked by proxy (e.g. `/usuario` visiting `/admin` is redirected to `/usuario`), logout button clears session and redirects to `/` (and visiting `/` while logged in bounces to role home), mobile viewport menu opens/closes, browser Back after logout does not reveal protected data (server re-validation).

---

## 6. Next Steps (Subsequent PRs)
1. Implement loan, voting, payment, contribution, and member-update Server Actions (`src/app/actions/{prestamos,pagos,aportes,socios}.ts`) and replace starter dashboard cards with live RLS-scoped queries and interactive forms (preserving `instant = false` or `<Suspense>` streaming per route).
2. Add `GET /api/reportes/extracto` PDF statement route for `SOCIO`/`ADMIN` (denied to `USUARIO`) and surface the download link only once the route is live.
3. Add server-side login rate limiting / temporary lockout per cédula/IP to complement GoTrue limits on PIN guessing.
4. Enforce retirement session policy when `retirarSocioAction` is implemented (ban/disable `auth.users` login or block `socios.estado = 'RETIRADO'` at login and in `obtenerSesionActual` if required by product).

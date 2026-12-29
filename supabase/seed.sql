-- Fondo ITPC — Baseline Seed (Synthetic / Non-PII Data Only)
--
-- Safe for local development and staging (supabase db reset / psql -f supabase/seed.sql).
-- All names, cédulas, phones, and emails are synthetic placeholders (.local domain).
--
-- Demo credentials (development ONLY — never use in production):
--   - ADMIN (Socio 01, tesorero, es_comite = true): cédula 1000000001, PIN 1234
--   - SOCIO  (Socios 02–12): cédula 1000000002–1000000012, PIN 1234
--   - Committee: Socios 01, 02, 03 have es_comite = true
--   - USUARIO (External borrower): cédula 1000000099, cédula-only login (pin_hash NULL)
--
-- Financial baseline (docs/BUSINESS_RULES.md):
--   - 12 active socios, each with $14.760.000 COP accumulated contributions
--     (2013-01 through 2026-12 monthly quotas: 50k / 60k / 70k / 100k / 150k = $14.760.000)
--   - Total contributions: $177.120.000 COP
--   - Fondo de reserva: $2.400.000 COP ($200.000 per active socio)
--
-- Idempotency:
--   - Deterministic UUIDs for auth.users/perfiles, socios, historial, reserva, and sample loan.
--   - ON CONFLICT DO NOTHING throughout (plus partial unique index on MENSUAL aportes).

BEGIN;

SET LOCAL search_path = public, extensions;

CREATE TEMP TABLE IF NOT EXISTS _seed_personas (
  n INTEGER PRIMARY KEY,
  auth_id UUID NOT NULL UNIQUE,
  socio_id UUID NOT NULL UNIQUE,
  nombre_completo TEXT NOT NULL,
  identificacion TEXT NOT NULL UNIQUE,
  telefono TEXT,
  email TEXT NOT NULL UNIQUE,
  es_socio_activo BOOLEAN NOT NULL,
  rol TEXT NOT NULL,
  pin_hash TEXT,
  es_comite BOOLEAN NOT NULL DEFAULT false
) ON COMMIT DROP;

INSERT INTO _seed_personas (
  n, auth_id, socio_id, nombre_completo, identificacion, telefono, email,
  es_socio_activo, rol, pin_hash, es_comite
)
SELECT
  n,
  ('a1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  ('b1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
  'Socio Demo ' || lpad(n::text, 2, '0'),
  (1000000000 + n)::text,
  (3000000000 + n)::text,
  'socio' || lpad(n::text, 2, '0') || '@demo.cooperativa-itpc.local',
  true,
  CASE WHEN n = 1 THEN 'ADMIN' ELSE 'SOCIO' END,
  crypt('1234', gen_salt('bf')),
  n <= 3
FROM generate_series(1, 12) AS n;

INSERT INTO _seed_personas (
  n, auth_id, socio_id, nombre_completo, identificacion, telefono, email,
  es_socio_activo, rol, pin_hash, es_comite
)
VALUES (
  99,
  'a1000000-0000-4000-8000-000000000099'::uuid,
  'b1000000-0000-4000-8000-000000000099'::uuid,
  'Usuario Externo Demo',
  '1000000099',
  '3000000099',
  'externo@demo.cooperativa-itpc.local',
  false,
  'USUARIO',
  NULL,
  false
);

-- 1. Supabase Auth users (linked 1:1 to perfiles.id)
INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  email_change,
  email_change_token_new,
  recovery_token
)
SELECT
  p.auth_id,
  '00000000-0000-0000-0000-000000000000'::uuid,
  'authenticated',
  'authenticated',
  p.email,
  COALESCE(p.pin_hash, crypt(gen_random_uuid()::text, gen_salt('bf'))),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now(),
  '',
  '',
  '',
  ''
FROM _seed_personas AS p
ON CONFLICT DO NOTHING;

-- 2. Socios (12 active members + 1 external borrower)
INSERT INTO public.socios (
  id,
  nombre_completo,
  identificacion,
  telefono,
  email,
  es_socio_activo,
  estado,
  fecha_ingreso
)
SELECT
  p.socio_id,
  p.nombre_completo,
  p.identificacion,
  p.telefono,
  p.email,
  p.es_socio_activo,
  'ACTIVO',
  CASE WHEN p.es_socio_activo THEN DATE '2013-01-01' ELSE DATE '2026-01-01' END
FROM _seed_personas AS p
ON CONFLICT DO NOTHING;

-- 3. Perfiles (roles, committee flags, hashed PINs)
INSERT INTO public.perfiles (
  id,
  socio_id,
  rol,
  pin_hash,
  es_comite
)
SELECT
  p.auth_id,
  p.socio_id,
  p.rol,
  p.pin_hash,
  p.es_comite
FROM _seed_personas AS p
ON CONFLICT DO NOTHING;

-- 4. Historical INGRESO audit records for the 12 founding members
INSERT INTO public.historial_novedades_socios (
  id,
  socio_id,
  tipo_novedad,
  fecha,
  monto_igualacion_esperado,
  modalidad_pago,
  observaciones
)
SELECT
  ('c1000000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid,
  p.socio_id,
  'INGRESO',
  DATE '2013-01-01',
  NULL,
  NULL,
  'Registro base historico: ingreso fundador sin cuota de igualacion previa (seed sintetico)'
FROM _seed_personas AS p
WHERE p.es_socio_activo
ON CONFLICT DO NOTHING;

-- 5. Monthly contributions 2013–2026 matching exact quota schedule
--    2013-2014: $50.000 | 2015-2016: $60.000 | 2017-2019: $70.000
--    2020-2024: $100.000 | 2025-2026: $150.000
--    Total per socio = $14.760.000 COP (168 monthly payments)
INSERT INTO public.aportes (
  socio_id,
  anio,
  mes,
  tipo,
  monto,
  fecha_pago,
  observaciones
)
SELECT
  p.socio_id,
  y.anio,
  m.mes,
  'MENSUAL',
  CASE
    WHEN y.anio BETWEEN 2013 AND 2014 THEN 50000
    WHEN y.anio BETWEEN 2015 AND 2016 THEN 60000
    WHEN y.anio BETWEEN 2017 AND 2019 THEN 70000
    WHEN y.anio BETWEEN 2020 AND 2024 THEN 100000
    ELSE 150000
  END::bigint,
  make_date(y.anio, m.mes, 1),
  'Cuota mensual historica base (seed sintetico)'
FROM _seed_personas AS p
CROSS JOIN generate_series(2013, 2026) AS y (anio)
CROSS JOIN generate_series(1, 12) AS m (mes)
WHERE p.es_socio_activo
ON CONFLICT DO NOTHING;

-- 6. Fondo de reserva: $200.000 COP per active socio ($2.400.000 COP total)
INSERT INTO public.fondo_reserva (
  id,
  socio_id,
  anio,
  monto,
  tipo_movimiento,
  fecha,
  observaciones
)
SELECT
  ('d1000000-0000-4000-8000-' || lpad(p.n::text, 12, '0'))::uuid,
  p.socio_id,
  2026,
  200000,
  'APORTE',
  DATE '2026-01-01',
  'Aporte base al fondo de reserva ($200.000 por socio activo)'
FROM _seed_personas AS p
WHERE p.es_socio_activo
ON CONFLICT DO NOTHING;

-- 7. One sample PENDIENTE_APROBACION loan request from the external USUARIO
--    Useful for testing committee queue and self-vote guard; does not affect
--    active loan portfolio or member contribution totals (saldo_capital = 0).
INSERT INTO public.prestamos (
  id,
  socio_id,
  monto_solicitado,
  saldo_capital,
  tasa_interes_mensual,
  estado,
  motivo_solicitud,
  fecha_solicitud
)
VALUES (
  'e1000000-0000-4000-8000-000000000001'::uuid,
  'b1000000-0000-4000-8000-000000000099'::uuid,
  1000000,
  0,
  3.00,
  'PENDIENTE_APROBACION',
  'Solicitud de prueba para validar votacion de comite (datos sinteticos)',
  TIMESTAMPTZ '2026-12-01 09:00:00-05'
)
ON CONFLICT DO NOTHING;

COMMIT;

-- Initial Supabase Database Schema & Row Level Security (RLS) for Fondo ITPC
-- Sources of truth:
--   - docs/DATABASE_SCHEMA.md
--   - docs/BUSINESS_RULES.md
--   - .opencode/agents/db-agent.md
--   - .opencode/agents/agent-rules.md
--
-- Conventions:
--   - UUID primary keys with gen_random_uuid()
--   - COP monetary amounts strictly BIGINT (integer pesos)
--   - Monthly interest rates NUMERIC(5,2), default 3.00
--   - snake_case Spanish identifiers, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
--   - Idempotent: safe to run repeatedly in a single transaction

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Tables (created in foreign-key dependency order)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.socios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre_completo TEXT NOT NULL,
  identificacion TEXT UNIQUE NOT NULL,
  telefono TEXT NULL,
  email TEXT NULL,
  es_socio_activo BOOLEAN NOT NULL DEFAULT false,
  estado TEXT NOT NULL DEFAULT 'ACTIVO',
  fecha_ingreso DATE NOT NULL DEFAULT CURRENT_DATE,
  fecha_retiro DATE NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT socios_estado_check CHECK (estado IN ('ACTIVO', 'RETIRADO')),
  CONSTRAINT socios_identificacion_not_blank CHECK (btrim(identificacion) <> ''),
  CONSTRAINT socios_fecha_retiro_valida CHECK (
    fecha_retiro IS NULL OR fecha_retiro >= fecha_ingreso
  )
);

CREATE TABLE IF NOT EXISTS public.perfiles (
  id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  socio_id UUID UNIQUE REFERENCES socios (id) ON DELETE SET NULL,
  rol TEXT NOT NULL DEFAULT 'USUARIO',
  pin_hash TEXT NULL,
  es_comite BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT perfiles_rol_check CHECK (rol IN ('ADMIN', 'SOCIO', 'USUARIO'))
);

CREATE TABLE IF NOT EXISTS public.historial_novedades_socios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id UUID NOT NULL REFERENCES socios (id),
  tipo_novedad TEXT NOT NULL,
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  monto_igualacion_esperado BIGINT NULL,
  modalidad_pago TEXT NULL,
  total_aportes_liquidados BIGINT NOT NULL DEFAULT 0,
  deuda_cruzada BIGINT NOT NULL DEFAULT 0,
  saldo_a_devolver BIGINT NOT NULL DEFAULT 0,
  observaciones TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT historial_novedades_tipo_check CHECK (tipo_novedad IN ('INGRESO', 'RETIRO')),
  CONSTRAINT historial_novedades_modalidad_check CHECK (
    modalidad_pago IS NULL OR modalidad_pago IN ('CONTADO', 'CUOTAS_IGUALACION')
  ),
  CONSTRAINT historial_novedades_igualacion_nonneg CHECK (
    monto_igualacion_esperado IS NULL OR monto_igualacion_esperado >= 0
  ),
  CONSTRAINT historial_novedades_aportes_nonneg CHECK (total_aportes_liquidados >= 0),
  CONSTRAINT historial_novedades_deuda_nonneg CHECK (deuda_cruzada >= 0),
  CONSTRAINT historial_novedades_saldo_nonneg CHECK (saldo_a_devolver >= 0)
);

CREATE TABLE IF NOT EXISTS public.aportes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id UUID NOT NULL REFERENCES socios (id),
  anio INTEGER NOT NULL,
  mes INTEGER NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'MENSUAL',
  monto BIGINT NOT NULL,
  fecha_pago DATE NOT NULL DEFAULT CURRENT_DATE,
  observaciones TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT aportes_mes_check CHECK (mes BETWEEN 1 AND 12),
  CONSTRAINT aportes_tipo_check CHECK (tipo IN ('MENSUAL', 'IGUALACION', 'LIQUIDACION')),
  CONSTRAINT aportes_monto_positive CHECK (monto > 0)
);

CREATE TABLE IF NOT EXISTS public.prestamos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id UUID NOT NULL REFERENCES socios (id),
  monto_solicitado BIGINT NOT NULL,
  saldo_capital BIGINT NOT NULL DEFAULT 0,
  tasa_interes_mensual NUMERIC(5,2) NOT NULL DEFAULT 3.00,
  estado TEXT NOT NULL DEFAULT 'PENDIENTE_APROBACION',
  motivo_solicitud TEXT NULL,
  motivo_excepcion TEXT NULL,
  fecha_solicitud TIMESTAMPTZ NOT NULL DEFAULT now(),
  fecha_desembolso DATE NULL,
  observaciones TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT prestamos_monto_solicitado_positive CHECK (monto_solicitado > 0),
  CONSTRAINT prestamos_saldo_capital_nonneg CHECK (saldo_capital >= 0),
  CONSTRAINT prestamos_tasa_interes_nonneg CHECK (tasa_interes_mensual >= 0),
  CONSTRAINT prestamos_estado_check CHECK (
    estado IN (
      'PENDIENTE_APROBACION',
      'APROBADO',
      'RECHAZADO',
      'ACTIVO',
      'EN_MORA',
      'CANCELADO'
    )
  )
);

CREATE TABLE IF NOT EXISTS public.aprobaciones_prestamo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prestamo_id UUID NOT NULL REFERENCES prestamos (id) ON DELETE CASCADE,
  comite_perfil_id UUID NOT NULL REFERENCES perfiles (id),
  voto TEXT NOT NULL,
  comentario TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT aprobaciones_prestamo_voto_check CHECK (voto IN ('APROBADO', 'RECHAZADO')),
  CONSTRAINT aprobaciones_prestamo_unique_voto UNIQUE (prestamo_id, comite_perfil_id)
);

CREATE TABLE IF NOT EXISTS public.pagos_prestamo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prestamo_id UUID NOT NULL REFERENCES prestamos (id),
  fecha_pago DATE NOT NULL DEFAULT CURRENT_DATE,
  abono_capital BIGINT NOT NULL DEFAULT 0,
  pago_intereses BIGINT NOT NULL DEFAULT 0,
  periodo_interes TEXT NULL,
  observaciones TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pagos_prestamo_abono_capital_nonneg CHECK (abono_capital >= 0),
  CONSTRAINT pagos_prestamo_pago_intereses_nonneg CHECK (pago_intereses >= 0)
);

CREATE TABLE IF NOT EXISTS public.fondo_reserva (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id UUID NULL REFERENCES socios (id),
  anio INTEGER NOT NULL,
  monto BIGINT NOT NULL,
  tipo_movimiento TEXT NOT NULL,
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  observaciones TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fondo_reserva_tipo_movimiento_check CHECK (
    tipo_movimiento IN ('APORTE', 'USO', 'AJUSTE')
  )
);

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS perfiles_socio_id_idx
  ON public.perfiles (socio_id);

CREATE INDEX IF NOT EXISTS historial_novedades_socios_socio_id_idx
  ON public.historial_novedades_socios (socio_id);

CREATE INDEX IF NOT EXISTS aportes_socio_id_idx
  ON public.aportes (socio_id);

-- Supports the 1-click monthly contribution checklist (prevents duplicate
-- MENSUAL quotas per member/year/month while allowing multiple IGUALACION rows).
CREATE UNIQUE INDEX IF NOT EXISTS aportes_mensual_unico_idx
  ON public.aportes (socio_id, anio, mes)
  WHERE tipo = 'MENSUAL';

CREATE INDEX IF NOT EXISTS prestamos_socio_id_idx
  ON public.prestamos (socio_id);

CREATE INDEX IF NOT EXISTS prestamos_estado_idx
  ON public.prestamos (estado);

CREATE INDEX IF NOT EXISTS aprobaciones_prestamo_comite_perfil_id_idx
  ON public.aprobaciones_prestamo (comite_perfil_id);

CREATE INDEX IF NOT EXISTS pagos_prestamo_prestamo_id_idx
  ON public.pagos_prestamo (prestamo_id);

CREATE INDEX IF NOT EXISTS fondo_reserva_socio_id_idx
  ON public.fondo_reserva (socio_id);

CREATE INDEX IF NOT EXISTS fondo_reserva_anio_idx
  ON public.fondo_reserva (anio);

-- ---------------------------------------------------------------------------
-- 3. RLS helper functions
--
-- SECURITY DEFINER + SET search_path = '' avoids infinite RLS recursion when
-- policies on perfiles (or other tables) read perfiles, and prevents search_path
-- hijacking. STABLE allows planner caching within a single statement.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_socio_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.socio_id
  FROM public.perfiles AS p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_rol()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.rol
  FROM public.perfiles AS p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles AS p
    WHERE p.id = auth.uid()
      AND p.rol = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_socio()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles AS p
    WHERE p.id = auth.uid()
      AND p.rol = 'SOCIO'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_comite()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.perfiles AS p
    WHERE p.id = auth.uid()
      AND p.es_comite = true
  );
$$;

REVOKE ALL ON FUNCTION public.current_socio_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_rol() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_socio() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_comite() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_socio_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_rol() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_socio() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_comite() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Table privileges (RLS still enforces row-level permissions)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'socios',
    'perfiles',
    'historial_novedades_socios',
    'aportes',
    'prestamos',
    'aprobaciones_prestamo',
    'pagos_prestamo',
    'fondo_reserva'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon;', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated;', tbl);
    EXECUTE format('GRANT ALL ON public.%I TO service_role;', tbl);
  END LOOP;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Row Level Security policies
--    ADMIN: full CRUD on every table via FOR ALL policies.
-- ---------------------------------------------------------------------------

-- 5.1 socios
DROP POLICY IF EXISTS socios_admin_all ON public.socios;
CREATE POLICY socios_admin_all
  ON public.socios
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS socios_select_own ON public.socios;
CREATE POLICY socios_select_own
  ON public.socios
  FOR SELECT
  TO authenticated
  USING (id = public.current_socio_id());

-- 5.2 perfiles
-- Self-UPDATE is intentionally omitted so users cannot escalate their own
-- rol or es_comite flag. PIN/profile changes go through Server Actions.
DROP POLICY IF EXISTS perfiles_admin_all ON public.perfiles;
CREATE POLICY perfiles_admin_all
  ON public.perfiles
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS perfiles_select_own ON public.perfiles;
CREATE POLICY perfiles_select_own
  ON public.perfiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

-- 5.3 historial_novedades_socios
DROP POLICY IF EXISTS historial_novedades_socios_admin_all ON public.historial_novedades_socios;
CREATE POLICY historial_novedades_socios_admin_all
  ON public.historial_novedades_socios
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS historial_novedades_socios_select_own_socio ON public.historial_novedades_socios;
CREATE POLICY historial_novedades_socios_select_own_socio
  ON public.historial_novedades_socios
  FOR SELECT
  TO authenticated
  USING (public.is_socio() AND socio_id = public.current_socio_id());

-- 5.4 aportes
DROP POLICY IF EXISTS aportes_admin_all ON public.aportes;
CREATE POLICY aportes_admin_all
  ON public.aportes
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS aportes_select_own_socio ON public.aportes;
CREATE POLICY aportes_select_own_socio
  ON public.aportes
  FOR SELECT
  TO authenticated
  USING (public.is_socio() AND socio_id = public.current_socio_id());

-- 5.5 prestamos
DROP POLICY IF EXISTS prestamos_admin_all ON public.prestamos;
CREATE POLICY prestamos_admin_all
  ON public.prestamos
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS prestamos_select_own ON public.prestamos;
CREATE POLICY prestamos_select_own
  ON public.prestamos
  FOR SELECT
  TO authenticated
  USING (socio_id = public.current_socio_id());

DROP POLICY IF EXISTS prestamos_select_comite_pending ON public.prestamos;
CREATE POLICY prestamos_select_comite_pending
  ON public.prestamos
  FOR SELECT
  TO authenticated
  USING (public.is_comite() AND estado = 'PENDIENTE_APROBACION');

DROP POLICY IF EXISTS prestamos_insert_own_pending ON public.prestamos;
CREATE POLICY prestamos_insert_own_pending
  ON public.prestamos
  FOR INSERT
  TO authenticated
  WITH CHECK (
    socio_id = public.current_socio_id()
    AND estado = 'PENDIENTE_APROBACION'
    AND saldo_capital = 0
  );

-- 5.6 aprobaciones_prestamo
DROP POLICY IF EXISTS aprobaciones_prestamo_admin_all ON public.aprobaciones_prestamo;
CREATE POLICY aprobaciones_prestamo_admin_all
  ON public.aprobaciones_prestamo
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS aprobaciones_prestamo_select_comite ON public.aprobaciones_prestamo;
CREATE POLICY aprobaciones_prestamo_select_comite
  ON public.aprobaciones_prestamo
  FOR SELECT
  TO authenticated
  USING (public.is_comite());

DROP POLICY IF EXISTS aprobaciones_prestamo_select_owner ON public.aprobaciones_prestamo;
CREATE POLICY aprobaciones_prestamo_select_owner
  ON public.aprobaciones_prestamo
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prestamos AS pr
      WHERE pr.id = aprobaciones_prestamo.prestamo_id
        AND pr.socio_id = public.current_socio_id()
    )
  );

DROP POLICY IF EXISTS aprobaciones_prestamo_insert_comite ON public.aprobaciones_prestamo;
CREATE POLICY aprobaciones_prestamo_insert_comite
  ON public.aprobaciones_prestamo
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_comite()
    AND comite_perfil_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.prestamos AS pr
      WHERE pr.id = aprobaciones_prestamo.prestamo_id
        AND pr.socio_id <> public.current_socio_id()
        AND pr.estado = 'PENDIENTE_APROBACION'
    )
  );

-- 5.7 pagos_prestamo
DROP POLICY IF EXISTS pagos_prestamo_admin_all ON public.pagos_prestamo;
CREATE POLICY pagos_prestamo_admin_all
  ON public.pagos_prestamo
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS pagos_prestamo_select_own ON public.pagos_prestamo;
CREATE POLICY pagos_prestamo_select_own
  ON public.pagos_prestamo
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.prestamos AS pr
      WHERE pr.id = pagos_prestamo.prestamo_id
        AND pr.socio_id = public.current_socio_id()
    )
  );

-- 5.8 fondo_reserva
DROP POLICY IF EXISTS fondo_reserva_admin_all ON public.fondo_reserva;
CREATE POLICY fondo_reserva_admin_all
  ON public.fondo_reserva
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS fondo_reserva_select_socio ON public.fondo_reserva;
CREATE POLICY fondo_reserva_select_socio
  ON public.fondo_reserva
  FOR SELECT
  TO authenticated
  USING (public.is_socio());

COMMIT;

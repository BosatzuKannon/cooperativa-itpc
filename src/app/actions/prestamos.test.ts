import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SesionUsuario } from "@/lib/auth/session";
import type { EstadoPrestamo, RolUsuario } from "@/lib/types";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  obtenerSesionActual: vi.fn<() => Promise<SesionUsuario | null>>(),
  createServerSupabaseClient: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  revalidatePath: vi.fn<(ruta: string) => void>(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  obtenerSesionActual: mocks.obtenerSesionActual,
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: mocks.createAdminSupabaseClient,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import {
  buscarPersonaPorCedulaAction,
  castCommitteeVoteAction,
  createLoanRequestAction,
  crearYDesembolsarPrestamoAction,
  disburseLoanAction,
  getHistoricoSolicitudesAction,
  getMisPrestamosAction,
  getPrestamoDetalleAction,
  getVotosPendientesAction,
  marcarPrestamoEnMoraAction,
  overrideRejectedLoanAction,
  overridePrestamoRechazadoAction,
  registerLoanPaymentAction,
  solicitarPrestamoAction,
  votarPrestamoAction,
} from "./prestamos";

type Fila = Record<string, unknown>;
type ErrorMock = { message: string; code?: string };

const PERFIL_ADMIN = "10000000-0000-4000-8000-000000000001";
const PERFIL_S2 = "10000000-0000-4000-8000-000000000002";
const PERFIL_S3 = "10000000-0000-4000-8000-000000000003";
const PERFIL_S4 = "10000000-0000-4000-8000-000000000004";
const PERFIL_RET = "10000000-0000-4000-8000-000000000005";
const PERFIL_USR = "10000000-0000-4000-8000-000000000099";

const SOCIO_ADMIN = "20000000-0000-4000-8000-000000000001";
const SOCIO_S2 = "20000000-0000-4000-8000-000000000002";
const SOCIO_S3 = "20000000-0000-4000-8000-000000000003";
const SOCIO_S4 = "20000000-0000-4000-8000-000000000004";
const SOCIO_RET = "20000000-0000-4000-8000-000000000005";
const SOCIO_USR = "20000000-0000-4000-8000-000000000099";

const LOAN_PEND_S4 = "30000000-0000-4000-8000-000000000001";
const LOAN_PEND_S3 = "30000000-0000-4000-8000-000000000002";
const LOAN_RECH_S4 = "30000000-0000-4000-8000-000000000003";
const LOAN_APROB_S4 = "30000000-0000-4000-8000-000000000004";
const LOAN_ACT_S4 = "30000000-0000-4000-8000-000000000005";
const LOAN_MORA_USR = "30000000-0000-4000-8000-000000000006";

const SESION_ADMIN: SesionUsuario = {
  userId: PERFIL_ADMIN,
  nombreCompleto: "Socio Uno Tesorero",
  rol: "ADMIN",
  socioId: SOCIO_ADMIN,
  esComite: true,
};

function sesionDe(
  userId: string,
  rol: RolUsuario,
  socioId: string,
  esComite = false,
): SesionUsuario {
  return {
    userId,
    rol,
    socioId,
    esComite,
    nombreCompleto: "Persona de prueba",
  };
}

interface EstadoBd {
  tablas: Record<string, Fila[]>;
  errores: Record<string, ErrorMock>;
  inserts: Array<{ tabla: string; filas: Fila[] }>;
  updates: Array<{ tabla: string; patch: Fila; ids: unknown[] }>;
  authCreados: Array<{ id: string; email: string }>;
  authEliminados: string[];
  contadorId: number;
  contadorAuth: number;
}

let db: EstadoBd;

function nuevaFilaPrestamo(
  parcial: Partial<Fila> & { id: string; socio_id: string; estado: EstadoPrestamo },
): Fila {
  return {
    monto_solicitado: 1_000_000,
    saldo_capital: 0,
    tasa_interes_mensual: "3.00",
    motivo_solicitud: null,
    motivo_excepcion: null,
    fecha_solicitud: "2026-12-20T10:00:00.000Z",
    fecha_desembolso: null,
    observaciones: null,
    created_at: "2026-12-20T10:00:00.000Z",
    ...parcial,
  };
}

function poblarTablasIniciales(): Record<string, Fila[]> {
  return {
    socios: [
      {
        id: SOCIO_ADMIN,
        nombre_completo: "Socio Uno Tesorero",
        identificacion: "1000000001",
        telefono: "3000000001",
        estado: "ACTIVO",
        es_socio_activo: true,
      },
      {
        id: SOCIO_S2,
        nombre_completo: "Socio Dos Comité",
        identificacion: "1000000002",
        telefono: "3000000002",
        estado: "ACTIVO",
        es_socio_activo: true,
      },
      {
        id: SOCIO_S3,
        nombre_completo: "Socio Tres Comité",
        identificacion: "1000000003",
        telefono: "3000000003",
        estado: "ACTIVO",
        es_socio_activo: true,
      },
      {
        id: SOCIO_S4,
        nombre_completo: "Socio Cuatro Solicitante",
        identificacion: "1000000004",
        telefono: "3000000004",
        estado: "ACTIVO",
        es_socio_activo: true,
      },
      {
        id: SOCIO_RET,
        nombre_completo: "Socio Retirado Comité",
        identificacion: "1000000005",
        telefono: "3000000005",
        estado: "RETIRADO",
        es_socio_activo: false,
      },
      {
        id: SOCIO_USR,
        nombre_completo: "Persona Externa Noventa y Nueve",
        identificacion: "1000000099",
        telefono: "3000000099",
        estado: "ACTIVO",
        es_socio_activo: false,
      },
    ],
    perfiles: [
      { id: PERFIL_ADMIN, socio_id: SOCIO_ADMIN, rol: "ADMIN", es_comite: true },
      { id: PERFIL_S2, socio_id: SOCIO_S2, rol: "SOCIO", es_comite: true },
      { id: PERFIL_S3, socio_id: SOCIO_S3, rol: "SOCIO", es_comite: true },
      { id: PERFIL_S4, socio_id: SOCIO_S4, rol: "SOCIO", es_comite: false },
      { id: PERFIL_RET, socio_id: SOCIO_RET, rol: "SOCIO", es_comite: true },
      { id: PERFIL_USR, socio_id: SOCIO_USR, rol: "USUARIO", es_comite: false },
    ],
    prestamos: [
      nuevaFilaPrestamo({
        id: LOAN_PEND_S4,
        socio_id: SOCIO_S4,
        monto_solicitado: 3_000_000,
        motivo_solicitud: "Capital de trabajo",
        fecha_solicitud: "2026-12-28T10:00:00.000Z",
        estado: "PENDIENTE_APROBACION",
      }),
      nuevaFilaPrestamo({
        id: LOAN_PEND_S3,
        socio_id: SOCIO_S3,
        monto_solicitado: 2_000_000,
        fecha_solicitud: "2026-12-27T10:00:00.000Z",
        estado: "PENDIENTE_APROBACION",
      }),
      nuevaFilaPrestamo({
        id: LOAN_RECH_S4,
        socio_id: SOCIO_S4,
        monto_solicitado: 1_500_000,
        fecha_solicitud: "2026-12-25T10:00:00.000Z",
        estado: "RECHAZADO",
      }),
      nuevaFilaPrestamo({
        id: LOAN_APROB_S4,
        socio_id: SOCIO_S4,
        monto_solicitado: 4_000_000,
        fecha_solicitud: "2026-12-24T10:00:00.000Z",
        estado: "APROBADO",
      }),
      nuevaFilaPrestamo({
        id: LOAN_ACT_S4,
        socio_id: SOCIO_S4,
        monto_solicitado: 2_000_000,
        saldo_capital: 1_200_000,
        tasa_interes_mensual: "2.50",
        fecha_solicitud: "2026-11-10T10:00:00.000Z",
        fecha_desembolso: "2026-11-10",
        estado: "ACTIVO",
      }),
      nuevaFilaPrestamo({
        id: LOAN_MORA_USR,
        socio_id: SOCIO_USR,
        monto_solicitado: 1_000_000,
        saldo_capital: 800_000,
        tasa_interes_mensual: "3.00",
        fecha_solicitud: "2026-10-05T10:00:00.000Z",
        fecha_desembolso: "2026-10-05",
        estado: "EN_MORA",
      }),
    ],
    aprobaciones_prestamo: [],
    pagos_prestamo: [
      {
        id: "40000000-0000-4000-8000-000000000001",
        prestamo_id: LOAN_ACT_S4,
        abono_capital: 800_000,
        pago_intereses: 50_000,
        fecha_pago: "2026-12-05",
        periodo_interes: "2026-12",
        observaciones: null,
        created_at: "2026-12-05T10:00:00.000Z",
      },
      {
        id: "40000000-0000-4000-8000-000000000002",
        prestamo_id: LOAN_MORA_USR,
        abono_capital: 200_000,
        pago_intereses: 30_000,
        fecha_pago: "2026-11-05",
        periodo_interes: "2026-11",
        observaciones: "Abono parcial",
        created_at: "2026-11-05T10:00:00.000Z",
      },
    ],
  };
}

function generarUuid(): string {
  db.contadorId += 1;
  return `00000000-0000-4000-8000-${String(db.contadorId).padStart(12, "0")}`;
}

function crearClienteSupabaseMock() {
  function crearBuilder(nombreTabla: string) {
    let operacion: "select" | "insert" | "update" | "delete" = "select";
    let columnas: string | null = null;
    let filasInsertar: Fila[] = [];
    let valoresActualizar: Fila = {};
    const filtrosEq: Array<[string, unknown]> = [];
    const filtrosIn: Array<[string, unknown[]]> = [];
    const ordenes: Array<{ col: string; asc: boolean }> = [];
    let rangoDesde: number | null = null;
    let rangoHasta: number | null = null;
    let limite: number | null = null;
    let memo: { data: unknown; error: ErrorMock | null } | null = null;

    const cumple = (fila: Fila): boolean => {
      for (const [col, val] of filtrosEq) {
        if (fila[col] !== val) return false;
      }
      for (const [col, vals] of filtrosIn) {
        if (!vals.includes(fila[col])) return false;
      }
      return true;
    };

    const ordenar = (filas: Fila[]): Fila[] => {
      if (ordenes.length === 0) return filas;
      const copia = [...filas];
      copia.sort((a, b) => {
        for (const ord of ordenes) {
          const va = a[ord.col] as string | number | null | undefined;
          const vb = b[ord.col] as string | number | null | undefined;
          if (va === vb) continue;
          if (va === null || va === undefined) return 1;
          if (vb === null || vb === undefined) return -1;
          if (va < vb) return ord.asc ? -1 : 1;
          if (va > vb) return ord.asc ? 1 : -1;
        }
        return 0;
      });
      return copia;
    };

    const proyectar = (fila: Fila): Fila => {
      if (!columnas || columnas === "*") return { ...fila };
      const salida: Fila = {};
      for (const col of columnas.split(",").map((c) => c.trim()).filter(Boolean)) {
        salida[col] = fila[col] !== undefined ? fila[col] : null;
      }
      return salida;
    };

    const aplicarVentana = (filas: Fila[]): Fila[] => {
      let salida = ordenar(filas);
      if (rangoDesde !== null && rangoHasta !== null) {
        salida = salida.slice(rangoDesde, rangoHasta + 1);
      }
      if (limite !== null) {
        salida = salida.slice(0, limite);
      }
      return salida;
    };

    const ejecutar = (): { data: unknown; error: ErrorMock | null } => {
      if (memo) return memo;
      const errorInyectado = db.errores[`${nombreTabla}.${operacion}`];
      if (errorInyectado) {
        memo = { data: null, error: errorInyectado };
        return memo;
      }

      const tabla = db.tablas[nombreTabla] ?? [];

      if (operacion === "delete") {
        if (db.tablas[nombreTabla]) {
          for (let i = tabla.length - 1; i >= 0; i -= 1) {
            if (cumple(tabla[i])) tabla.splice(i, 1);
          }
        }
        memo = { data: null, error: null };
        return memo;
      }

      if (operacion === "insert") {
        for (const candidata of filasInsertar) {
          if (
            nombreTabla === "aprobaciones_prestamo" &&
            tabla.some(
              (f) =>
                f.prestamo_id === candidata.prestamo_id &&
                f.comite_perfil_id === candidata.comite_perfil_id,
            )
          ) {
            memo = {
              data: null,
              error: { code: "23505", message: "duplicate key value" },
            };
            return memo;
          }
          if (
            nombreTabla === "socios" &&
            candidata.identificacion !== undefined &&
            tabla.some((f) => f.identificacion === candidata.identificacion)
          ) {
            memo = {
              data: null,
              error: { code: "23505", message: "duplicate key value" },
            };
            return memo;
          }
          if (
            nombreTabla === "perfiles" &&
            tabla.some((f) => f.id === candidata.id)
          ) {
            memo = {
              data: null,
              error: { code: "23505", message: "duplicate key value" },
            };
            return memo;
          }
        }

        const ahora = "2026-12-29T15:00:00.000Z";
        const nuevas: Fila[] = filasInsertar.map((f) => {
          const base: Fila =
            nombreTabla === "prestamos"
              ? { fecha_solicitud: ahora }
              : nombreTabla === "socios"
                ? { fecha_ingreso: "2026-12-29", estado: "ACTIVO", es_socio_activo: false }
                : {};
          const limpio: Fila = { ...base };
          for (const [k, v] of Object.entries(f)) {
            if (v !== undefined) limpio[k] = v;
          }
          return {
            id: generarUuid(),
            created_at: ahora,
            ...limpio,
          };
        });
        db.tablas[nombreTabla] = tabla;
        tabla.push(...nuevas);
        db.inserts.push({
          tabla: nombreTabla,
          filas: nuevas.map((f) => ({ ...f })),
        });
        memo = { data: aplicarVentana(nuevas).map(proyectar), error: null };
        return memo;
      }

      if (operacion === "update") {
        const afectadas: Fila[] = [];
        for (const fila of tabla) {
          if (cumple(fila)) {
            Object.assign(fila, valoresActualizar);
            afectadas.push({ ...fila });
          }
        }
        if (afectadas.length > 0) {
          db.updates.push({
            tabla: nombreTabla,
            patch: { ...valoresActualizar },
            ids: afectadas.map((f) => f.id),
          });
        }
        memo = { data: aplicarVentana(afectadas).map(proyectar), error: null };
        return memo;
      }

      const encontradas = tabla.filter(cumple).map((f) => ({ ...f }));
      memo = { data: aplicarVentana(encontradas).map(proyectar), error: null };
      return memo;
    };

    const builder = {
      select(cols?: string) {
        columnas = cols ?? "*";
        return builder;
      },
      insert(filas: Fila | Fila[]) {
        operacion = "insert";
        filasInsertar = Array.isArray(filas) ? filas : [filas];
        return builder;
      },
      update(valores: Fila) {
        operacion = "update";
        valoresActualizar = valores;
        return builder;
      },
      delete() {
        operacion = "delete";
        return builder;
      },
      eq(col: string, valor: unknown) {
        filtrosEq.push([col, valor]);
        return builder;
      },
      in(col: string, valores: unknown[]) {
        filtrosIn.push([col, valores]);
        return builder;
      },
      order(col: string, opciones?: { ascending?: boolean }) {
        ordenes.push({ col, asc: opciones?.ascending !== false });
        return builder;
      },
      range(desde: number, hasta: number) {
        rangoDesde = desde;
        rangoHasta = hasta;
        return builder;
      },
      limit(n: number) {
        limite = n;
        return builder;
      },
      async maybeSingle() {
        const r = ejecutar();
        return {
          data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
          error: r.error,
        };
      },
      async single() {
        const r = ejecutar();
        return {
          data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data,
          error: r.error,
        };
      },
      then(
        onFulfilled?: ((valor: { data: unknown; error: ErrorMock | null }) => unknown) | null,
        onRejected?: ((motivo: unknown) => unknown) | null,
      ) {
        return Promise.resolve(ejecutar()).then(onFulfilled, onRejected);
      },
    };
    return builder;
  }

  return {
    from(nombreTabla: string) {
      return crearBuilder(nombreTabla);
    },
    auth: {
      admin: {
        createUser: async (datos: { email: string }) => {
          if (db.errores["auth.createUser"]) {
            return { data: { user: null }, error: db.errores["auth.createUser"] };
          }
          mocks.createUser(datos);
          db.contadorAuth += 1;
          const id = `50000000-0000-4000-8000-${String(db.contadorAuth).padStart(12, "0")}`;
          db.authCreados.push({ id, email: datos.email });
          return { data: { user: { id, email: datos.email } }, error: null };
        },
        deleteUser: async (id: string) => {
          db.authEliminados.push(id);
          await mocks.deleteUser(id);
          return { data: {}, error: null };
        },
      },
    },
  };
}

function contarInserts(tabla: string): number {
  return db.inserts
    .filter((i) => i.tabla === tabla)
    .reduce((acc, i) => acc + i.filas.length, 0);
}

function obtenerPrestamoBd(id: string): Fila {
  const fila = db.tablas.prestamos.find((p) => p.id === id);
  if (!fila) throw new Error(`Préstamo ${id} no encontrado en mock.`);
  return fila;
}

function fechaHoyColombiaEsperada(): string {
  return new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

beforeEach(() => {
  db = {
    tablas: poblarTablasIniciales(),
    errores: {},
    inserts: [],
    updates: [],
    authCreados: [],
    authEliminados: [],
    contadorId: 0,
    contadorAuth: 0,
  };

  mocks.obtenerSesionActual.mockReset();
  mocks.obtenerSesionActual.mockResolvedValue(SESION_ADMIN);
  mocks.createServerSupabaseClient.mockReset();
  mocks.createServerSupabaseClient.mockImplementation(async () =>
    crearClienteSupabaseMock(),
  );
  mocks.createAdminSupabaseClient.mockReset();
  mocks.createAdminSupabaseClient.mockImplementation(() =>
    crearClienteSupabaseMock(),
  );
  mocks.revalidatePath.mockReset();
  mocks.createUser.mockReset();
  mocks.deleteUser.mockReset();
});

describe("createLoanRequestAction y solicitarPrestamoAction", () => {
  it("rechaza usuarios no autenticados sin escribir en base de datos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(null);
    const res = await createLoanRequestAction({ monto_solicitado: 1_000_000 });
    expect(res.ok).toBe(false);
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("USUARIO externo crea su propia solicitud en PENDIENTE_APROBACION con tasa 3 y saldo 0", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
    );
    const res = await createLoanRequestAction({
      monto_solicitado: "2500000",
      motivo_solicitud: "  Compra de materiales  ",
      tasa_interes_mensual: 9,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.socio_id).toBe(SOCIO_USR);
    expect(res.data.estado).toBe("PENDIENTE_APROBACION");
    expect(res.data.monto_solicitado).toBe(2_500_000);
    expect(res.data.saldo_capital).toBe(0);
    expect(res.data.tasa_interes_mensual).toBe(3);
    expect(res.data.motivo_solicitud).toBe("Compra de materiales");
    expect(res.data.fecha_desembolso).toBeNull();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/socio");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/usuario");
  });

  it("SOCIO crea solicitud propia con motivo opcional en null", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    const res = await createLoanRequestAction({ monto_solicitado: 800_000 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.motivo_solicitud).toBeNull();
    expect(res.data.tasa_interes_mensual).toBe(3);
  });

  it("impide a un no ADMIN crear solicitud a nombre de otro socio_id", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    const res = await createLoanRequestAction({
      monto_solicitado: 1_000_000,
      socio_id: SOCIO_S3,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/propio|nombre/i);
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("impide a un no ADMIN forzar tasa_interes_mensual distinta de 3%", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
    );
    const res = await createLoanRequestAction({
      monto_solicitado: 1_000_000,
      tasa_interes_mensual: 0,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.tasa_interes_mensual).toBe(3);
  });

  it("ADMIN crea solicitud para otro socio por socio_id con tasa editable", async () => {
    const res = await createLoanRequestAction({
      monto_solicitado: 1_200_000,
      socio_id: SOCIO_S4,
      tasa_interes_mensual: "2.25",
      motivo_solicitud: "Gestión tesorero",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.socio_id).toBe(SOCIO_S4);
    expect(res.data.tasa_interes_mensual).toBe(2.25);
    expect(res.data.estado).toBe("PENDIENTE_APROBACION");
  });

  it("ADMIN crea solicitud para persona externa buscando por identificacion", async () => {
    const res = await createLoanRequestAction({
      monto_solicitado: 900_000,
      identificacion: "1000000099",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.socio_id).toBe(SOCIO_USR);
  });

  it("rechaza solicitud para socio en estado RETIRADO o cédula inexistente", async () => {
    const retirado = await createLoanRequestAction({
      monto_solicitado: 900_000,
      identificacion: "1000000005",
    });
    expect(retirado.ok).toBe(false);
    if (!retirado.ok) expect(retirado.error).toMatch(/RETIRADO/);

    const inexistente = await createLoanRequestAction({
      monto_solicitado: 900_000,
      identificacion: "999999999",
    });
    expect(inexistente.ok).toBe(false);
    if (!inexistente.ok) expect(inexistente.error).toMatch(/no existe|persona/i);
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("rechaza montos inválidos con mensajes en español y sin insertar", async () => {
    for (const monto of [0, -100, 12.5, "abc"]) {
      const res = await createLoanRequestAction({ monto_solicitado: monto });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/monto/i);
    }
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("propaga fallo de base de datos en español sin revalidar rutas", async () => {
    db.errores["prestamos.insert"] = { message: "connection reset by peer" };
    const res = await createLoanRequestAction({ monto_solicitado: 1_000_000 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).not.toContain("peer");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("solicitarPrestamoAction delega en la misma lógica de creación", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    const res = await solicitarPrestamoAction({
      monto_solicitado: 600_000,
      motivo_solicitud: "Préstamo de prueba",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.socio_id).toBe(SOCIO_S4);
    expect(contarInserts("prestamos")).toBe(1);
  });
});

describe("castCommitteeVoteAction y votarPrestamoAction", () => {
  it("rechaza no autenticados, USUARIO y no comité (incluido ADMIN sin es_comite)", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(null);
    expect((await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO")).ok).toBe(false);

    const noPermitidos: SesionUsuario[] = [
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
      sesionDe(PERFIL_ADMIN, "ADMIN", SOCIO_ADMIN, false),
    ];
    for (const sesion of noPermitidos) {
      mocks.obtenerSesionActual.mockResolvedValue(sesion);
      const res = await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/comité/i);
    }
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("un voto APROBADO individual deja el préstamo PENDIENTE_APROBACION y guarda comentario", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(
      LOAN_PEND_S4,
      "APROBADO",
      "  Buen historial  ",
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("PENDIENTE_APROBACION");
    expect(res.data.voto).toBe("APROBADO");
    expect(contarInserts("aprobaciones_prestamo")).toBe(1);
    const votos = db.tablas.aprobaciones_prestamo;
    expect(votos[0]).toMatchObject({
      prestamo_id: LOAN_PEND_S4,
      comite_perfil_id: PERFIL_S2,
      voto: "APROBADO",
      comentario: "Buen historial",
    });
    expect(obtenerPrestamoBd(LOAN_PEND_S4).estado).toBe("PENDIENTE_APROBACION");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/comite");
  });

  it("cualquier voto RECHAZADO pasa inmediatamente el préstamo a RECHAZADO", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(LOAN_PEND_S4, "RECHAZADO");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("RECHAZADO");
    expect(obtenerPrestamoBd(LOAN_PEND_S4).estado).toBe("RECHAZADO");
  });

  it("aprueba por unanimidad de los demás miembros activos del comité (excluye al solicitante del comité)", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(SESION_ADMIN);
    const votoAdmin = await castCommitteeVoteAction(LOAN_PEND_S3, "APROBADO");
    expect(votoAdmin.ok).toBe(true);
    if (!votoAdmin.ok) return;
    expect(votoAdmin.data.estado).toBe("PENDIENTE_APROBACION");

    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const votoS2 = await castCommitteeVoteAction(LOAN_PEND_S3, "APROBADO");
    expect(votoS2.ok).toBe(true);
    if (!votoS2.ok) return;
    expect(votoS2.data.estado).toBe("APROBADO");
    expect(obtenerPrestamoBd(LOAN_PEND_S3).estado).toBe("APROBADO");
  });

  it("bloquea el auto-voto sobre solicitud del propio miembro del comité", async () => {
    const propiaS2 = "30000000-0000-4000-8000-000000000099";
    db.tablas.prestamos.push(
      nuevaFilaPrestamo({
        id: propiaS2,
        socio_id: SOCIO_S2,
        estado: "PENDIENTE_APROBACION",
      }),
    );
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(propiaS2, "APROBADO");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/propia solicitud|propio/i);
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("bloquea voto duplicado del mismo miembro del comité", async () => {
    db.tablas.aprobaciones_prestamo.push({
      id: "60000000-0000-4000-8000-000000000001",
      prestamo_id: LOAN_PEND_S4,
      comite_perfil_id: PERFIL_S2,
      voto: "APROBADO",
      comentario: null,
    });
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(LOAN_PEND_S4, "RECHAZADO");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/ya registró su voto/i);
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
    expect(obtenerPrestamoBd(LOAN_PEND_S4).estado).toBe("PENDIENTE_APROBACION");
  });

  it("traduce colisión 23505 en base de datos a mensaje de voto duplicado en español", async () => {
    db.errores["aprobaciones_prestamo.insert"] = {
      code: "23505",
      message: "duplicate key value violates unique constraint",
    };
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/ya registraste tu voto|ya registr/i);
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("rechaza votos sobre préstamos que no están PENDIENTE_APROBACION", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await castCommitteeVoteAction(LOAN_ACT_S4, "APROBADO");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("PENDIENTE_APROBACION");
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("revalida membresía del comité en BD: bloquea retirado o destituido aunque su sesión diga esComite true", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_RET, "SOCIO", SOCIO_RET, true),
    );
    const retirado = await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO");
    expect(retirado.ok).toBe(false);
    if (!retirado.ok) expect(retirado.error).toMatch(/comité/i);

    const perfilS2 = db.tablas.perfiles.find((p) => p.id === PERFIL_S2);
    if (perfilS2) perfilS2.es_comite = false;
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const destituido = await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO");
    expect(destituido.ok).toBe(false);
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("rechaza voto inválido, UUID inválido, comentario extenso o préstamo inexistente", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const votoMalo = await castCommitteeVoteAction(LOAN_PEND_S4, "ABSTENCION");
    expect(votoMalo.ok).toBe(false);
    if (!votoMalo.ok) expect(votoMalo.error).toContain("APROBADO o RECHAZADO");

    expect((await castCommitteeVoteAction("no-uuid", "APROBADO")).ok).toBe(false);
    expect(
      (await castCommitteeVoteAction(LOAN_PEND_S4, "APROBADO", "x".repeat(501))).ok,
    ).toBe(false);
    const inexistente = await castCommitteeVoteAction(
      "99999999-9999-4999-8999-999999999999",
      "APROBADO",
    );
    expect(inexistente.ok).toBe(false);
    expect(contarInserts("aprobaciones_prestamo")).toBe(0);
  });

  it("votarPrestamoAction delega en castCommitteeVoteAction", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await votarPrestamoAction(LOAN_PEND_S4, "RECHAZADO", "Riesgo alto");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("RECHAZADO");
  });
});

describe("overrideRejectedLoanAction y overridePrestamoRechazadoAction", () => {
  it("solo ADMIN puede aplicar override (ni SOCIO de comité ni USUARIO)", async () => {
    for (const sesion of [
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
    ]) {
      mocks.obtenerSesionActual.mockResolvedValue(sesion);
      const res = await overrideRejectedLoanAction(LOAN_RECH_S4, "Excepción");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/administrador/i);
    }
    expect(obtenerPrestamoBd(LOAN_RECH_S4).estado).toBe("RECHAZADO");
  });

  it("ADMIN cambia RECHAZADO a APROBADO con motivo_excepcion guardado", async () => {
    const res = await overrideRejectedLoanAction(
      LOAN_RECH_S4,
      "  Excepción aprobada por asamblea  ",
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("APROBADO");
    expect(res.data.motivo_excepcion).toBe("Excepción aprobada por asamblea");
    const fila = obtenerPrestamoBd(LOAN_RECH_S4);
    expect(fila.estado).toBe("APROBADO");
    expect(fila.motivo_excepcion).toBe("Excepción aprobada por asamblea");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("permite override sin motivo_excepcion (guarda null)", async () => {
    const res = await overridePrestamoRechazadoAction(LOAN_RECH_S4);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("APROBADO");
    expect(res.data.motivo_excepcion).toBeNull();
  });

  it("rechaza override en estados distintos de RECHAZADO", async () => {
    for (const id of [LOAN_ACT_S4, LOAN_APROB_S4, LOAN_PEND_S4]) {
      const res = await overrideRejectedLoanAction(id, "Motivo");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("RECHAZADO");
    }
    expect(obtenerPrestamoBd(LOAN_APROB_S4).estado).toBe("APROBADO");
  });

  it("rechaza UUID inválido, motivo muy largo o préstamo inexistente", async () => {
    expect((await overrideRejectedLoanAction("mal", "x")).ok).toBe(false);
    expect(
      (await overrideRejectedLoanAction(LOAN_RECH_S4, "x".repeat(1001))).ok,
    ).toBe(false);
    expect(
      (await overrideRejectedLoanAction("99999999-9999-4999-8999-999999999999")).ok,
    ).toBe(false);
  });
});

describe("disburseLoanAction", () => {
  it("solo ADMIN puede desembolsar (ni SOCIO de comité)", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await disburseLoanAction(LOAN_APROB_S4, 3, "2026-12-29");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/administrador/i);
    expect(obtenerPrestamoBd(LOAN_APROB_S4).estado).toBe("APROBADO");
  });

  it("pasa APROBADO a ACTIVO con saldo_capital = monto_solicitado, tasa editable y fecha", async () => {
    const res = await disburseLoanAction(LOAN_APROB_S4, "2.50", "2026-12-29");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("ACTIVO");
    expect(res.data.saldo_capital).toBe(4_000_000);
    expect(res.data.tasa_interes_mensual).toBe(2.5);
    expect(res.data.fecha_desembolso).toBe("2026-12-29");
  });

  it("usa tasa 3 y fecha de hoy en Colombia por defecto", async () => {
    const res = await disburseLoanAction(LOAN_APROB_S4);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.tasa_interes_mensual).toBe(3);
    expect(res.data.fecha_desembolso).toBe(fechaHoyColombiaEsperada());
  });

  it("solo desembolsa préstamos en estado APROBADO", async () => {
    for (const id of [LOAN_PEND_S4, LOAN_RECH_S4, LOAN_ACT_S4, LOAN_MORA_USR]) {
      const res = await disburseLoanAction(id, 3, "2026-12-29");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toContain("APROBADO");
    }
  });

  it("rechaza tasa o fecha inválidas con mensajes en español", async () => {
    for (const tasa of ["3,5", "1.234", -1]) {
      const res = await disburseLoanAction(LOAN_APROB_S4, tasa, "2026-12-29");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/tasa/i);
    }
    const fechaMala = await disburseLoanAction(LOAN_APROB_S4, 3, "2026-02-30");
    expect(fechaMala.ok).toBe(false);
    if (!fechaMala.ok) expect(fechaMala.error).toMatch(/fecha/i);
    expect(obtenerPrestamoBd(LOAN_APROB_S4).estado).toBe("APROBADO");
  });
});

describe("registerLoanPaymentAction", () => {
  it("solo ADMIN puede registrar abonos y pagos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 100_000,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/administrador/i);
    expect(contarInserts("pagos_prestamo")).toBe(0);
  });

  it("inserta pago con abono_capital, pago_intereses y periodo_interes y descuenta saldo_capital", async () => {
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: "200000",
      pago_intereses: "30000",
      periodo_interes: "2026-12",
      observaciones: "Pago en efectivo",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.saldo_capital).toBe(1_000_000);
    expect(res.data.estado).toBe("ACTIVO");

    expect(contarInserts("pagos_prestamo")).toBe(1);
    const nuevos = db.tablas.pagos_prestamo.filter((p) => p.prestamo_id === LOAN_ACT_S4);
    expect(nuevos.length).toBe(2);
    const insertado = nuevos.find((p) => p.id !== "40000000-0000-4000-8000-000000000001");
    expect(insertado).toMatchObject({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 200_000,
      pago_intereses: 30_000,
      periodo_interes: "2026-12",
      fecha_pago: fechaHoyColombiaEsperada(),
      observaciones: "Pago en efectivo",
    });
  });

  it("cancela automáticamente el préstamo cuando saldo_capital llega a cero", async () => {
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 1_200_000,
      pago_intereses: 30_000,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.saldo_capital).toBe(0);
    expect(res.data.estado).toBe("CANCELADO");
    expect(res.mensaje).toMatch(/CANCELADO/);
  });

  it("mantiene EN_MORA si tras el abono aún queda saldo y cancela si queda en cero", async () => {
    const parcial = await registerLoanPaymentAction({
      prestamo_id: LOAN_MORA_USR,
      abono_capital: 100_000,
      pago_intereses: 0,
    });
    expect(parcial.ok).toBe(true);
    if (!parcial.ok) return;
    expect(parcial.data.estado).toBe("EN_MORA");
    expect(parcial.data.saldo_capital).toBe(700_000);

    const total = await registerLoanPaymentAction({
      prestamo_id: LOAN_MORA_USR,
      abono_capital: 700_000,
    });
    expect(total.ok).toBe(true);
    if (!total.ok) return;
    expect(total.data.estado).toBe("CANCELADO");
  });

  it("permite pagos solo de intereses sin modificar el saldo de capital", async () => {
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 0,
      pago_intereses: 30_000,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.saldo_capital).toBe(1_200_000);
    expect(res.data.estado).toBe("ACTIVO");
  });

  it("bloquea sobrepago (abono_capital mayor al saldo) sin insertar ni actualizar", async () => {
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 1_200_001,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/saldo de capital/i);
    expect(contarInserts("pagos_prestamo")).toBe(0);
    expect(db.updates.filter((u) => u.tabla === "prestamos")).toHaveLength(0);
  });

  it("bloquea pago en cero o montos negativos/decimales", async () => {
    for (const payload of [
      { prestamo_id: LOAN_ACT_S4, abono_capital: 0, pago_intereses: 0 },
      { prestamo_id: LOAN_ACT_S4 },
      { prestamo_id: LOAN_ACT_S4, abono_capital: -1 },
      { prestamo_id: LOAN_ACT_S4, pago_intereses: "10.5" },
    ]) {
      const res = await registerLoanPaymentAction(payload);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/abono|pago|monto|intereses/i);
    }
    expect(contarInserts("pagos_prestamo")).toBe(0);
  });

  it("rechaza pagos sobre préstamos que no estén ACTIVO ni EN_MORA", async () => {
    for (const id of [LOAN_PEND_S4, LOAN_APROB_S4, LOAN_RECH_S4]) {
      const res = await registerLoanPaymentAction({
        prestamo_id: id,
        abono_capital: 10_000,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/ACTIVO o EN_MORA/);
    }
    expect(contarInserts("pagos_prestamo")).toBe(0);
  });

  it("si falla el insert del pago no modifica el saldo del préstamo", async () => {
    db.errores["pagos_prestamo.insert"] = { message: "constraint failed" };
    const res = await registerLoanPaymentAction({
      prestamo_id: LOAN_ACT_S4,
      abono_capital: 50_000,
    });
    expect(res.ok).toBe(false);
    expect(obtenerPrestamoBd(LOAN_ACT_S4).saldo_capital).toBe(1_200_000);
  });
});

describe("marcarPrestamoEnMoraAction", () => {
  it("solo ADMIN puede marcar mora y solo desde estado ACTIVO", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, false),
    );
    expect((await marcarPrestamoEnMoraAction(LOAN_ACT_S4)).ok).toBe(false);

    mocks.obtenerSesionActual.mockResolvedValue(SESION_ADMIN);
    const ok = await marcarPrestamoEnMoraAction(LOAN_ACT_S4);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.data.estado).toBe("EN_MORA");

    for (const id of [LOAN_PEND_S4, LOAN_APROB_S4, LOAN_MORA_USR]) {
      const res = await marcarPrestamoEnMoraAction(id);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatch(/ACTIVO/);
    }
  });
});

describe("buscarPersonaPorCedulaAction", () => {
  it("solo ADMIN puede buscar personas por cédula", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    const res = await buscarPersonaPorCedulaAction("1000000099");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/administrador/i);
  });

  it("devuelve datos de persona existente (incluido RETIRADO) y found=false si no existe", async () => {
    const existente = await buscarPersonaPorCedulaAction("1000000099");
    expect(existente.ok).toBe(true);
    if (!existente.ok) return;
    expect(existente.data).toMatchObject({
      found: true,
      socio_id: SOCIO_USR,
      identificacion: "1000000099",
      nombre_completo: "Persona Externa Noventa y Nueve",
      estado: "ACTIVO",
    });

    const retirado = await buscarPersonaPorCedulaAction("1000000005");
    expect(retirado.ok).toBe(true);
    if (retirado.ok) expect(retirado.data.estado).toBe("RETIRADO");

    const nuevo = await buscarPersonaPorCedulaAction("999999999");
    expect(nuevo.ok).toBe(true);
    if (!nuevo.ok) return;
    expect(nuevo.data.found).toBe(false);
    expect(nuevo.data.socio_id).toBeNull();
  });

  it("rechaza cédula con formato inválido", async () => {
    const res = await buscarPersonaPorCedulaAction("abc12");
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/cédula/i);
  });
});

describe("crearYDesembolsarPrestamoAction", () => {
  it("solo ADMIN puede crear y desembolsar directamente", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1000000099",
      monto_solicitado: 1_000_000,
    });
    expect(res.ok).toBe(false);
  });

  it("desembolsa préstamo nuevo ACTIVO a persona existente sin crear otro socio ni usuario auth", async () => {
    const sociosIniciales = db.tablas.socios.length;
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1000000099",
      monto_solicitado: "1500000",
      tasa_interes_mensual: "2.75",
      fecha_desembolso: "2026-12-29",
      motivo_solicitud: "Crédito directo externo",
      observaciones: "Entrega en oficina",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.estado).toBe("ACTIVO");
    expect(res.data.socio_id).toBe(SOCIO_USR);
    expect(res.data.monto_solicitado).toBe(1_500_000);
    expect(res.data.saldo_capital).toBe(1_500_000);
    expect(res.data.tasa_interes_mensual).toBe(2.75);
    expect(res.data.fecha_desembolso).toBe("2026-12-29");
    expect(res.data.motivo_solicitud).toBe("Crédito directo externo");
    expect(res.data.observaciones).toBe("Entrega en oficina");
    expect(db.tablas.socios.length).toBe(sociosIniciales);
    expect(db.authCreados).toHaveLength(0);
  });

  it("registra persona nueva externa (socios + auth.users + perfiles USUARIO) y desembolsa", async () => {
    const sociosAntes = db.tablas.socios.length;
    const perfilesAntes = db.tablas.perfiles.length;

    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1012345678",
      nombre_completo: "  Nuevo Prestatario Externo  ",
      telefono: "3111234567",
      monto_solicitado: 2_000_000,
      tasa_interes_mensual: 3,
      fecha_desembolso: "2026-12-28",
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(db.tablas.socios.length).toBe(sociosAntes + 1);
    expect(db.tablas.perfiles.length).toBe(perfilesAntes + 1);
    expect(db.authCreados).toHaveLength(1);
    expect(res.data.socio_id).toBe(db.authCreados[0] ? res.data.socio_id : "");
    const nuevoSocio = db.tablas.socios.find(
      (s) => s.identificacion === "1012345678",
    );
    expect(nuevoSocio).toMatchObject({
      nombre_completo: "Nuevo Prestatario Externo",
      es_socio_activo: false,
      estado: "ACTIVO",
    });
    const nuevoPerfil = db.tablas.perfiles.find(
      (p) => p.socio_id === nuevoSocio?.id,
    );
    expect(nuevoPerfil).toMatchObject({
      id: db.authCreados[0].id,
      rol: "USUARIO",
      es_comite: false,
    });
    expect(res.data.socio_id).toBe(nuevoSocio?.id);
    expect(res.data.estado).toBe("ACTIVO");
  });

  it("exige nombre_completo cuando la cédula no existe y no crea nada sin él", async () => {
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1012345678",
      monto_solicitado: 2_000_000,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/nombre completo/i);
    expect(db.tablas.socios.some((s) => s.identificacion === "1012345678")).toBe(false);
    expect(db.authCreados).toHaveLength(0);
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("bloquea desembolso a persona RETIRADA", async () => {
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1000000005",
      monto_solicitado: 1_000_000,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("RETIRADO");
    expect(contarInserts("prestamos")).toBe(0);
    expect(db.authCreados).toHaveLength(0);
  });

  it("con prestamo_id desembolsa el APROBADO existente conservando su monto_solicitado", async () => {
    const prestamosAntes = db.tablas.prestamos.length;
    const res = await crearYDesembolsarPrestamoAction({
      prestamo_id: LOAN_APROB_S4,
      identificacion: "1000000004",
      monto_solicitado: 9_999_999,
      tasa_interes_mensual: 2.5,
      fecha_desembolso: "2026-12-29",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(db.tablas.prestamos.length).toBe(prestamosAntes);
    expect(res.data.id).toBe(LOAN_APROB_S4);
    expect(res.data.estado).toBe("ACTIVO");
    expect(res.data.saldo_capital).toBe(4_000_000);
    expect(res.data.monto_solicitado).toBe(4_000_000);
    expect(res.data.tasa_interes_mensual).toBe(2.5);
  });

  it("con prestamo_id valida que pertenezca a la cédula y esté APROBADO", async () => {
    const ajeno = await crearYDesembolsarPrestamoAction({
      prestamo_id: LOAN_APROB_S4,
      identificacion: "1000000099",
      monto_solicitado: 4_000_000,
    });
    expect(ajeno.ok).toBe(false);
    if (!ajeno.ok) expect(ajeno.error).toMatch(/pertenece/i);

    const noAprobado = await crearYDesembolsarPrestamoAction({
      prestamo_id: LOAN_ACT_S4,
      identificacion: "1000000004",
      monto_solicitado: 2_000_000,
    });
    expect(noAprobado.ok).toBe(false);
    if (!noAprobado.ok) expect(noAprobado.error).toContain("APROBADO");
  });

  it("revierte socio y usuario auth si falla la inserción del perfil", async () => {
    db.errores["perfiles.insert"] = { message: "perfiles insert failed" };
    const sociosAntes = db.tablas.socios.length;
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1012345678",
      nombre_completo: "Persona Revertida",
      monto_solicitado: 1_000_000,
    });

    expect(res.ok).toBe(false);
    expect(db.tablas.socios.length).toBe(sociosAntes);
    expect(db.authCreados).toHaveLength(1);
    expect(db.authEliminados).toContain(db.authCreados[0].id);
    expect(contarInserts("prestamos")).toBe(0);
  });

  it("revierte socio recién creado si falla la creación en auth.users", async () => {
    db.errores["auth.createUser"] = { message: "auth unavailable" };
    const sociosAntes = db.tablas.socios.length;
    const res = await crearYDesembolsarPrestamoAction({
      identificacion: "1012345678",
      nombre_completo: "Persona Sin Auth",
      monto_solicitado: 1_000_000,
    });

    expect(res.ok).toBe(false);
    expect(db.tablas.socios.length).toBe(sociosAntes);
    expect(contarInserts("prestamos")).toBe(0);
  });
});

describe("getMisPrestamosAction y getPrestamoDetalleAction", () => {
  it("getMisPrestamosAction devuelve solo préstamos propios con pagos, progreso y tasa numérica", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
    );
    const res = await getMisPrestamosAction();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.prestamos.length).toBe(1);
    expect(res.data.prestamos[0].id).toBe(LOAN_MORA_USR);
    expect(res.data.prestamos[0].tasa_interes_mensual).toBe(3);
    expect(res.data.prestamos[0].pagos).toHaveLength(1);
    expect(res.data.prestamos[0].pagos[0].abono_capital).toBe(200_000);
    expect(res.data.prestamos[0].progreso_votos.total_elegibles).toBe(3);
  });

  it("getMisPrestamosAction ordena por fecha_solicitud descendente", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    const res = await getMisPrestamosAction();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const fechas = res.data.prestamos.map((p) => p.fecha_solicitud);
    expect(fechas).toEqual([...fechas].sort().reverse());
    expect(res.data.prestamos.every((p) => p.socio_id === SOCIO_S4)).toBe(true);
  });

  it("getPrestamoDetalleAction permite al dueño, al ADMIN y al comité solo en pendientes", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
    );
    expect((await getPrestamoDetalleAction(LOAN_ACT_S4)).ok).toBe(true);

    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S3, "SOCIO", SOCIO_S3, true),
    );
    expect((await getPrestamoDetalleAction(LOAN_PEND_S4)).ok).toBe(true);
    expect((await getPrestamoDetalleAction(LOAN_ACT_S4)).ok).toBe(false);
    expect((await getPrestamoDetalleAction(LOAN_RECH_S4)).ok).toBe(false);

    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_ADMIN, "ADMIN", SOCIO_ADMIN, false),
    );
    expect((await getPrestamoDetalleAction(LOAN_ACT_S4)).ok).toBe(true);
  });

  it("rechaza detalle sin sesión, con UUID inválido o inexistente", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(null);
    expect((await getPrestamoDetalleAction(LOAN_PEND_S4)).ok).toBe(false);

    mocks.obtenerSesionActual.mockResolvedValue(SESION_ADMIN);
    expect((await getPrestamoDetalleAction("bad")).ok).toBe(false);
    expect(
      (await getPrestamoDetalleAction("99999999-9999-4999-8999-999999999999")).ok,
    ).toBe(false);
  });
});

describe("getVotosPendientesAction", () => {
  it("exige permiso de votación del comité (excluye SOCIO normal, USUARIO y ADMIN sin es_comite)", async () => {
    for (const sesion of [
      sesionDe(PERFIL_S4, "SOCIO", SOCIO_S4, false),
      sesionDe(PERFIL_USR, "USUARIO", SOCIO_USR, false),
      sesionDe(PERFIL_ADMIN, "ADMIN", SOCIO_ADMIN, false),
    ]) {
      mocks.obtenerSesionActual.mockResolvedValue(sesion);
      expect((await getVotosPendientesAction()).ok).toBe(false);
    }
  });

  it("lista PENDIENTE_APROBACION excluyendo las solicitudes propias y las ya votadas por el miembro", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S3, "SOCIO", SOCIO_S3, true),
    );
    const res = await getVotosPendientesAction();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const ids = res.data.prestamos.map((p) => p.id);
    expect(ids).toContain(LOAN_PEND_S4);
    expect(ids).not.toContain(LOAN_PEND_S3);
    expect(ids).not.toContain(LOAN_ACT_S4);
    expect(res.data.prestamos[0].nombre_solicitante).toBe("Socio Cuatro Solicitante");
    expect(res.data.prestamos[0].progreso_votos.total_elegibles).toBe(3);

    db.tablas.aprobaciones_prestamo.push({
      id: "60000000-0000-4000-8000-000000000009",
      prestamo_id: LOAN_PEND_S4,
      comite_perfil_id: PERFIL_S3,
      voto: "APROBADO",
      comentario: null,
    });
    const trasVotar = await getVotosPendientesAction();
    expect(trasVotar.ok).toBe(true);
    if (!trasVotar.ok) return;
    expect(trasVotar.data.prestamos.map((p) => p.id)).not.toContain(LOAN_PEND_S4);
  });

  it("permite a ADMIN con es_comite ver pendientes excluyendo sus propias solicitudes", async () => {
    db.tablas.prestamos.push(
      nuevaFilaPrestamo({
        id: "30000000-0000-4000-8000-000000000077",
        socio_id: SOCIO_ADMIN,
        estado: "PENDIENTE_APROBACION",
      }),
    );
    mocks.obtenerSesionActual.mockResolvedValue(SESION_ADMIN);
    const res = await getVotosPendientesAction();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.prestamos.map((p) => p.socio_id)).not.toContain(SOCIO_ADMIN);
    expect(res.data.prestamos.map((p) => p.id)).toContain(LOAN_PEND_S4);
  });
});

describe("getHistoricoSolicitudesAction", () => {
  it("solo ADMIN puede consultar el histórico de solicitudes", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesionDe(PERFIL_S2, "SOCIO", SOCIO_S2, true),
    );
    expect((await getHistoricoSolicitudesAction()).ok).toBe(false);
  });

  it("devuelve todas las solicitudes con datos de persona, pagos y progreso ordenadas desc", async () => {
    const res = await getHistoricoSolicitudesAction();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.prestamos).toHaveLength(db.tablas.prestamos.length);
    const primero = res.data.prestamos[0];
    expect(primero.nombre_solicitante.length).toBeGreaterThan(0);
    expect(primero.identificacion.length).toBeGreaterThan(0);
    const activo = res.data.prestamos.find((p) => p.id === LOAN_ACT_S4);
    expect(activo?.pagos).toHaveLength(1);
    expect(activo?.tasa_interes_mensual).toBe(2.5);

    const fechas = res.data.prestamos.map((p) => p.fecha_solicitud);
    expect(fechas).toEqual([...fechas].sort().reverse());
  });

  it("filtra por estado válido y rechaza estados inexistentes", async () => {
    const rechazados = await getHistoricoSolicitudesAction({ estado: "RECHAZADO" });
    expect(rechazados.ok).toBe(true);
    if (!rechazados.ok) return;
    expect(rechazados.data.prestamos.every((p) => p.estado === "RECHAZADO")).toBe(true);

    const todos = await getHistoricoSolicitudesAction({ estado: "TODOS" });
    expect(todos.ok).toBe(true);

    const invalido = await getHistoricoSolicitudesAction({
      estado: "INVENTADO" as unknown as EstadoPrestamo,
    });
    expect(invalido.ok).toBe(false);
    if (!invalido.ok) expect(invalido.error).toMatch(/estado/i);
  });
});

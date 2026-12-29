import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SesionUsuario } from "@/lib/auth/session";
import type { RolUsuario } from "@/lib/types";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  obtenerSesionActual: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  createAdminSupabaseClient: vi.fn(),
  revalidatePath: vi.fn(),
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
  getChecklistAportesMensualesAction,
  getMisAportesAction,
  getMovimientosFondoReservaAction,
  getResumenCooperativaAction,
  registrarAporteIndividualAction,
  registrarAportesMensualesAction,
  registrarMovimientoFondoReservaAction,
} from "./aportes";

type Fila = Record<string, unknown>;

interface ErrorDb {
  message: string;
  code?: string;
}

type ProveedorErrorInsert =
  | ErrorDb
  | null
  | ((filas: Fila[]) => ErrorDb | null);

interface OpcionesTabla {
  errorSelect?: ErrorDb | null;
  errorInsert?: ProveedorErrorInsert;
}

interface RegistroInsert {
  tabla: string;
  filas: Fila[];
}

interface EstadoConsulta {
  tabla: string;
  operacion: "select" | "insert";
  columnas: string | null;
  filtrosEq: Array<[string, unknown]>;
  filtrosIn: Array<[string, unknown[]]>;
  ordenes: Array<{ columna: string; ascendente: boolean }>;
  limite: number | null;
  rango: [number, number] | null;
  filasInsert: Fila[];
}

interface ResultadoConsultaDb {
  data: unknown;
  error: ErrorDb | null;
}

interface ConsultaMock extends PromiseLike<ResultadoConsultaDb> {
  select(columnas?: string): ConsultaMock;
  eq(columna: string, valor: unknown): ConsultaMock;
  in(columna: string, valores: readonly unknown[]): ConsultaMock;
  order(columna: string, opciones?: { ascending?: boolean }): ConsultaMock;
  limit(valor: number): ConsultaMock;
  range(desde: number, hasta: number): ConsultaMock;
  insert(filas: unknown): ConsultaMock;
  maybeSingle(): Promise<ResultadoConsultaDb>;
  single(): Promise<ResultadoConsultaDb>;
  then<TResult1 = ResultadoConsultaDb, TResult2 = never>(
    onfulfilled?: ((value: ResultadoConsultaDb) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2>;
}

function copiarFilas(filas: Fila[]): Fila[] {
  return filas.map((fila) => ({ ...fila }));
}

function compararValores(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "es");
}

function crearClienteMock(
  almacen: Record<string, Fila[]>,
  opcionesTablas: Record<string, OpcionesTabla>,
  contadorId: { valor: number },
) {
  const consultas: EstadoConsulta[] = [];
  const inserciones: RegistroInsert[] = [];

  function resolverConsulta(consulta: EstadoConsulta): ResultadoConsultaDb {
    const opciones = opcionesTablas[consulta.tabla] ?? {};
    const filasBase = almacen[consulta.tabla] ?? [];

    if (consulta.operacion === "insert") {
      const configurado = opciones.errorInsert;
      const error =
        typeof configurado === "function"
          ? configurado(consulta.filasInsert)
          : (configurado ?? null);
      if (error) {
        return { data: null, error };
      }

      consulta.filasInsert.forEach((fila) => {
        contadorId.valor += 1;
        const completa: Fila = {
          id: `generado-${contadorId.valor}`,
          created_at: "2026-12-29T12:00:00.000Z",
          fecha: "2026-12-29",
          fecha_pago: "2026-12-29",
          observaciones: null,
          ...fila,
        };
        filasBase.push(completa);
      });
      almacen[consulta.tabla] = filasBase;
      inserciones.push({
        tabla: consulta.tabla,
        filas: copiarFilas(consulta.filasInsert),
      });
      return { data: null, error: null };
    }

    if (opciones.errorSelect) {
      return { data: null, error: opciones.errorSelect };
    }

    let resultado = filasBase.filter((fila) => {
      for (const [columna, valor] of consulta.filtrosEq) {
        if (fila[columna] !== valor) return false;
      }
      for (const [columna, valores] of consulta.filtrosIn) {
        if (!valores.includes(fila[columna])) return false;
      }
      return true;
    });

    if (consulta.ordenes.length > 0) {
      resultado = [...resultado].sort((a, b) => {
        for (const orden of consulta.ordenes) {
          const comparacion = compararValores(
            a[orden.columna],
            b[orden.columna],
          );
          if (comparacion !== 0) {
            return orden.ascendente ? comparacion : -comparacion;
          }
        }
        return 0;
      });
    }

    if (consulta.rango) {
      resultado = resultado.slice(consulta.rango[0], consulta.rango[1] + 1);
    } else if (consulta.limite !== null) {
      resultado = resultado.slice(0, consulta.limite);
    }

    if (consulta.columnas && consulta.columnas.trim() !== "*") {
      const columnasPermitidas = consulta.columnas
        .split(",")
        .map((columna) => columna.trim())
        .filter((columna) => columna.length > 0);
      return {
        data: resultado.map((fila) => {
          const proyectada: Fila = {};
          for (const columna of columnasPermitidas) {
            proyectada[columna] = fila[columna] ?? null;
          }
          return proyectada;
        }),
        error: null,
      };
    }

    return { data: copiarFilas(resultado), error: null };
  }

  const from = vi.fn((tabla: string) => {
    const estado: EstadoConsulta = {
      tabla,
      operacion: "select",
      columnas: null,
      filtrosEq: [],
      filtrosIn: [],
      ordenes: [],
      limite: null,
      rango: null,
      filasInsert: [],
    };
    consultas.push(estado);

    const cadena: ConsultaMock = {
      select(columnas?: string) {
        estado.columnas = columnas ?? null;
        return cadena;
      },
      eq(columna: string, valor: unknown) {
        estado.filtrosEq.push([columna, valor]);
        return cadena;
      },
      in(columna: string, valores: readonly unknown[]) {
        estado.filtrosIn.push([columna, [...valores]]);
        return cadena;
      },
      order(columna: string, opciones?: { ascending?: boolean }) {
        estado.ordenes.push({
          columna,
          ascendente: opciones?.ascending !== false,
        });
        return cadena;
      },
      limit(valor: number) {
        estado.limite = valor;
        return cadena;
      },
      range(desde: number, hasta: number) {
        estado.rango = [desde, hasta];
        return cadena;
      },
      insert(filas: unknown) {
        estado.operacion = "insert";
        estado.filasInsert = Array.isArray(filas)
          ? copiarFilas(filas as Fila[])
          : [{ ...(filas as Fila) }];
        return cadena;
      },
      async maybeSingle() {
        const resultado = resolverConsulta(estado);
        const filas = Array.isArray(resultado.data) ? resultado.data : [];
        return {
          data: filas.length > 0 ? filas[0] : null,
          error: resultado.error,
        };
      },
      async single() {
        const resultado = resolverConsulta(estado);
        const filas = Array.isArray(resultado.data) ? resultado.data : [];
        return {
          data: filas.length > 0 ? filas[0] : null,
          error: resultado.error,
        };
      },
      then(onfulfilled, onrejected) {
        return Promise.resolve(resolverConsulta(estado)).then(
          onfulfilled,
          onrejected,
        );
      },
    };

    return cadena;
  });

  return { cliente: { from }, from, consultas, inserciones };
}

const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const S4 = "44444444-4444-4444-8444-444444444444";
const S5 = "55555555-5555-4555-8555-555555555555";
const EXT = "99999999-9999-4999-8999-999999999999";
const A1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const A2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function sociosPorDefecto(): Fila[] {
  return [
    {
      id: S1,
      nombre_completo: "Socio Uno",
      identificacion: "1000000001",
      es_socio_activo: true,
      estado: "ACTIVO",
    },
    {
      id: S2,
      nombre_completo: "Socio Dos",
      identificacion: "1000000002",
      es_socio_activo: true,
      estado: "ACTIVO",
    },
    {
      id: S3,
      nombre_completo: "Socio Tres",
      identificacion: "1000000003",
      es_socio_activo: true,
      estado: "ACTIVO",
    },
    {
      id: S4,
      nombre_completo: "Socio Retirado",
      identificacion: "1000000004",
      es_socio_activo: false,
      estado: "RETIRADO",
    },
    {
      id: S5,
      nombre_completo: "Socio Con Bandera Retirada",
      identificacion: "1000000005",
      es_socio_activo: true,
      estado: "RETIRADO",
    },
    {
      id: EXT,
      nombre_completo: "Externo No Socio",
      identificacion: "1000000099",
      es_socio_activo: false,
      estado: "ACTIVO",
    },
  ];
}

function prepararEntorno(opciones?: {
  aportes?: Fila[];
  prestamos?: Fila[];
  pagos?: Fila[];
  fondoReserva?: Fila[];
  erroresSelect?: Record<string, ErrorDb>;
  erroresInsert?: Record<string, ProveedorErrorInsert>;
}) {
  const almacen: Record<string, Fila[]> = {
    socios: copiarFilas(sociosPorDefecto()),
    aportes: copiarFilas(opciones?.aportes ?? []),
    prestamos: copiarFilas(opciones?.prestamos ?? []),
    pagos_prestamo: copiarFilas(opciones?.pagos ?? []),
    fondo_reserva: copiarFilas(opciones?.fondoReserva ?? []),
  };
  const erroresSelect = opciones?.erroresSelect ?? {};
  const erroresInsert = opciones?.erroresInsert ?? {};
  const opcionesTablas: Record<string, OpcionesTabla> = {};
  for (const tabla of Object.keys(almacen)) {
    opcionesTablas[tabla] = {
      errorSelect: erroresSelect[tabla] ?? null,
      errorInsert: erroresInsert[tabla] ?? null,
    };
  }

  const contadorId = { valor: 1000 };
  const ssr = crearClienteMock(almacen, opcionesTablas, contadorId);
  const admin = crearClienteMock(almacen, opcionesTablas, contadorId);

  mocks.createServerSupabaseClient.mockResolvedValue(ssr.cliente);
  mocks.createAdminSupabaseClient.mockReturnValue(admin.cliente);

  return { almacen, ssr, admin };
}

function sesion(rol: RolUsuario, overrides?: Partial<SesionUsuario>): SesionUsuario {
  return {
    userId: "auth-user-1",
    socioId: S1,
    nombreCompleto: "Persona Prueba",
    rol,
    esComite: false,
    ...overrides,
  };
}

function datosDeExito<T>(
  resultado: { ok: true; data: T } | { ok: false; error: string },
): T {
  if (!resultado.ok) {
    throw new Error(`Se esperaba éxito y llegó error: ${resultado.error}`);
  }
  return resultado.data;
}

function mensajeDeError(
  resultado: { ok: false; error: string } | { ok: true },
): string {
  if (resultado.ok) {
    throw new Error("Se esperaba un resultado de error y la acción tuvo éxito.");
  }
  expect(resultado.error.length).toBeGreaterThan(8);
  expect(resultado.error).not.toMatch(
    /Invalid input|Expected |received |Too small|Too big|duplicate key value violates|violates foreign key/i,
  );
  return resultado.error;
}

function totalInserciones(cliente: ReturnType<typeof crearClienteMock>): number {
  return cliente.inserciones.length;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("control de acceso por rol en acciones de aportes", () => {
  it("sin sesión autenticada ninguna acción consulta ni escribe en la base de datos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(null);
    prepararEntorno();

    const resultados = [
      await registrarAportesMensualesAction(2027, 1, [S1]),
      await registrarAporteIndividualAction({
        socio_id: S1,
        anio: 2027,
        mes: 1,
        tipo: "IGUALACION",
        monto: 200_000,
      }),
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "APORTE",
        monto: 100_000,
        anio: 2027,
      }),
      await getChecklistAportesMensualesAction(2027, 1),
      await getMovimientosFondoReservaAction(),
      await getMisAportesAction(),
      await getResumenCooperativaAction(),
    ];

    for (const resultado of resultados) {
      mensajeDeError(resultado);
    }
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("USUARIO externo no puede leer aportes ni resumen cooperativo ni ejecutar acciones ADMIN", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("USUARIO"));
    prepararEntorno();

    const resultados = [
      await getMisAportesAction(),
      await getResumenCooperativaAction(),
      await getChecklistAportesMensualesAction(2027, 1),
      await getMovimientosFondoReservaAction(),
      await registrarAportesMensualesAction(2027, 1, [S1]),
      await registrarAporteIndividualAction({
        socio_id: S1,
        anio: 2027,
        mes: 1,
        tipo: "IGUALACION",
        monto: 200_000,
      }),
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "APORTE",
        monto: 100_000,
        anio: 2027,
      }),
    ];

    for (const resultado of resultados) {
      mensajeDeError(resultado);
    }
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it.each(["SOCIO"] as const)(
    "%s (incluido miembro de comité) no puede usar acciones de escritura ni checklist ADMIN",
    async (rol) => {
      for (const esComite of [false, true]) {
        mocks.obtenerSesionActual.mockResolvedValue(
          sesion(rol, { esComite }),
        );
        const entorno = prepararEntorno();

        const resultados = [
          await registrarAportesMensualesAction(2027, 1, [S1]),
          await registrarAporteIndividualAction({
            socio_id: S1,
            anio: 2027,
            mes: 1,
            tipo: "IGUALACION",
            monto: 200_000,
          }),
          await registrarMovimientoFondoReservaAction({
            tipo_movimiento: "APORTE",
            monto: 100_000,
            anio: 2027,
          }),
          await getChecklistAportesMensualesAction(2027, 1),
          await getMovimientosFondoReservaAction(),
        ];

        for (const resultado of resultados) {
          mensajeDeError(resultado);
        }
        expect(totalInserciones(entorno.ssr)).toBe(0);
        expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
        expect(mocks.revalidatePath).not.toHaveBeenCalled();
      }
    },
  );
});

describe("registrarAportesMensualesAction", () => {
  it("registra la cuota mensual por defecto ($150.000 en 2026/2027) usando el cliente RLS de sesión", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno();

    const resultado = await registrarAportesMensualesAction(2027, 1, [S1, S2]);
    const datos = datosDeExito(resultado);

    expect(datos).toEqual({ registrados: 2, omitidos: 0, monto: 150_000 });
    expect(resultado.ok && resultado.mensaje).toMatch(/registr/i);
    expect(entorno.ssr.inserciones).toHaveLength(1);
    expect(entorno.ssr.inserciones[0]?.tabla).toBe("aportes");
    expect(entorno.ssr.inserciones[0]?.filas).toEqual([
      { socio_id: S1, anio: 2027, mes: 1, tipo: "MENSUAL", monto: 150_000 },
      { socio_id: S2, anio: 2027, mes: 1, tipo: "MENSUAL", monto: 150_000 },
    ]);
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/socio");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/comite");
  });

  it("usa la cuota histórica del año correspondiente (2013 → $50.000, 2022 → $100.000) y admite monto personalizado", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    prepararEntorno();

    expect(datosDeExito(await registrarAportesMensualesAction(2013, 2, [S1])).monto).toBe(50_000);
    expect(datosDeExito(await registrarAportesMensualesAction(2022, 2, [S1])).monto).toBe(100_000);
    expect(datosDeExito(await registrarAportesMensualesAction(2026, 3, [S1], 180_000)).monto).toBe(180_000);
  });

  it("omite socios que ya pagaron MENSUAL en el período e inserta solo los pendientes sin duplicar", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({
      aportes: [
        {
          id: A1,
          socio_id: S1,
          anio: 2027,
          mes: 4,
          tipo: "MENSUAL",
          monto: 150_000,
        },
        {
          id: A2,
          socio_id: S2,
          anio: 2027,
          mes: 4,
          tipo: "IGUALACION",
          monto: 500_000,
        },
      ],
    });

    const datos = datosDeExito(
      await registrarAportesMensualesAction(2027, 4, [S1, S2]),
    );

    expect(datos).toEqual({ registrados: 1, omitidos: 1, monto: 150_000 });
    expect(entorno.ssr.inserciones).toHaveLength(1);
    expect(entorno.ssr.inserciones[0]?.filas).toEqual([
      { socio_id: S2, anio: 2027, mes: 4, tipo: "MENSUAL", monto: 150_000 },
    ]);
  });

  it("falla en español sin insertar si todos los socios seleccionados ya tienen cuota mensual", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({
      aportes: [
        { id: A1, socio_id: S1, anio: 2027, mes: 5, tipo: "MENSUAL", monto: 150_000 },
        { id: A2, socio_id: S2, anio: 2027, mes: 5, tipo: "MENSUAL", monto: 150_000 },
      ],
    });

    mensajeDeError(await registrarAportesMensualesAction(2027, 5, [S1, S2]));
    expect(totalInserciones(entorno.ssr)).toBe(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza socios retirados o externos (USUARIO) sin insertar nada", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));

    for (const seleccion of [[S1, S4], [S5], [EXT], [S1, EXT]]) {
      const entorno = prepararEntorno();
      mensajeDeError(
        await registrarAportesMensualesAction(2027, 6, seleccion),
      );
      expect(totalInserciones(entorno.ssr)).toBe(0);
    }
  });

  it("rechaza entradas inválidas con mensajes en español antes de abrir cliente de base de datos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));

    const llamadas: Array<() => Promise<unknown>> = [
      () => registrarAportesMensualesAction(2027, 0, [S1]),
      () => registrarAportesMensualesAction(2027, 13, [S1]),
      () => registrarAportesMensualesAction(2012, 1, [S1]),
      () => registrarAportesMensualesAction(2027, 1, []),
      () => registrarAportesMensualesAction(2027, 1, [S1, S1]),
      () => registrarAportesMensualesAction(2027, 1, ["no-uuid"]),
      () => registrarAportesMensualesAction(2027, 1, [S1], 0),
      () => registrarAportesMensualesAction(2027, 1, [S1], 150.5),
    ];

    for (const llamar of llamadas) {
      mensajeDeError((await llamar()) as { ok: false; error: string });
    }
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("convierte errores de base de datos y carreras 23505 en mensajes claros en español", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));

    const conErrorLectura = prepararEntorno({
      erroresSelect: { socios: { message: "connection timeout" } },
    });
    mensajeDeError(
      await registrarAportesMensualesAction(2027, 7, [S1]),
    );
    expect(totalInserciones(conErrorLectura.ssr)).toBe(0);

    prepararEntorno({
      erroresInsert: {
        aportes: { message: "duplicate key value", code: "23505" },
      },
    });
    const mensaje23505 = mensajeDeError(
      await registrarAportesMensualesAction(2027, 7, [S1]),
    );
    expect(mensaje23505).toMatch(/ya|duplicad|registrad/i);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();

    prepararEntorno({
      erroresInsert: { aportes: { message: "unexpected failure" } },
    });
    mensajeDeError(await registrarAportesMensualesAction(2027, 8, [S1]));
  });
});

describe("registrarAporteIndividualAction", () => {
  const base = {
    socio_id: S1,
    anio: 2027,
    mes: 2,
    monto: 150_000,
  };

  it("registra MENSUAL sin fecha_pago explícita (usa DEFAULT CURRENT_DATE) y conserva fecha_pago dada", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno();

    const datos = datosDeExito(
      await registrarAporteIndividualAction(base),
    );
    expect(datos).toMatchObject({ tipo: "MENSUAL", monto: 150_000 });
    const filaSinFecha = entorno.ssr.inserciones[0]?.filas[0];
    expect(filaSinFecha).toMatchObject({
      socio_id: S1,
      anio: 2027,
      mes: 2,
      tipo: "MENSUAL",
      monto: 150_000,
    });
    expect(filaSinFecha && "fecha_pago" in filaSinFecha).toBe(false);

    datosDeExito(
      await registrarAporteIndividualAction({
        ...base,
        mes: 3,
        fecha_pago: "2027-03-15",
        observaciones: "Pago en oficina",
      }),
    );
    expect(entorno.ssr.inserciones[1]?.filas[0]).toMatchObject({
      fecha_pago: "2027-03-15",
      observaciones: "Pago en oficina",
    });
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("bloquea MENSUAL duplicado en el mismo período pero permite múltiples IGUALACION y LIQUIDACION", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({
      aportes: [
        { id: A1, socio_id: S1, anio: 2027, mes: 2, tipo: "MENSUAL", monto: 150_000 },
      ],
    });

    const dup = await registrarAporteIndividualAction(base);
    mensajeDeError(dup);
    expect(mensajeDeError(dup)).toMatch(/ya tiene|duplicad|registrad/i);
    expect(totalInserciones(entorno.ssr)).toBe(0);

    datosDeExito(
      await registrarAporteIndividualAction({ ...base, tipo: "IGUALACION", monto: 2_000_000 }),
    );
    datosDeExito(
      await registrarAporteIndividualAction({ ...base, tipo: "IGUALACION", monto: 1_000_000 }),
    );
    expect(entorno.almacen.aportes.filter((a) => a.socio_id === S1 && a.tipo === "IGUALACION")).toHaveLength(2);
  });

  it("permite LIQUIDACION para socio RETIRADO pero no para préstamista externo, y restringe MENSUAL/IGUALACION a socios activos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    prepararEntorno();

    datosDeExito(
      await registrarAporteIndividualAction({
        ...base,
        socio_id: S4,
        tipo: "LIQUIDACION",
        monto: 5_000_000,
      }),
    );
    datosDeExito(
      await registrarAporteIndividualAction({
        ...base,
        socio_id: S5,
        tipo: "LIQUIDACION",
        monto: 3_000_000,
      }),
    );

    mensajeDeError(
      await registrarAporteIndividualAction({ ...base, socio_id: S4, tipo: "MENSUAL" }),
    );
    mensajeDeError(
      await registrarAporteIndividualAction({ ...base, socio_id: S5, tipo: "IGUALACION" }),
    );
    for (const tipo of ["MENSUAL", "IGUALACION", "LIQUIDACION"] as const) {
      mensajeDeError(
        await registrarAporteIndividualAction({ ...base, socio_id: EXT, tipo }),
      );
    }
  });

  it("falla en español si el socio no existe, si monto/tipo/fecha son inválidos o si falla el INSERT", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    prepararEntorno();

    const inexistente = await registrarAporteIndividualAction({
      ...base,
      socio_id: "66666666-6666-4666-8666-666666666666",
    });
    mensajeDeError(inexistente);
    const llamadasPrevias = mocks.createServerSupabaseClient.mock.calls.length;
    expect(llamadasPrevias).toBeGreaterThan(0);

    for (const entrada of [
      { ...base, monto: 0 },
      { ...base, monto: -10 },
      { ...base, monto: 12.5 },
      { ...base, tipo: "BONO" },
      { ...base, fecha_pago: "2027-02-30" },
    ]) {
      mensajeDeError(
        await registrarAporteIndividualAction(entrada),
      );
    }
    expect(mocks.createServerSupabaseClient.mock.calls.length).toBe(llamadasPrevias);

    prepararEntorno({
      erroresInsert: { aportes: { message: "duplicate", code: "23505" } },
    });
    mensajeDeError(await registrarAporteIndividualAction(base));

    prepararEntorno({
      erroresInsert: { aportes: { message: "fk", code: "23503" } },
    });
    mensajeDeError(
      await registrarAporteIndividualAction({ ...base, tipo: "IGUALACION" }),
    );
  });
});

describe("registrarMovimientoFondoReservaAction", () => {
  const reservaBase = [
    { id: "r1", socio_id: S1, anio: 2026, monto: 2_400_000, tipo_movimiento: "APORTE", fecha: "2026-01-01" },
    { id: "r2", socio_id: null, anio: 2026, monto: 200_000, tipo_movimiento: "USO", fecha: "2026-06-01" },
  ];

  it("registra APORTE, USO y AJUSTE (positivo o negativo) devolviendo saldo_resultante exacto", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({ fondoReserva: reservaBase });
    const saldoInicial = 2_200_000;

    expect(
      datosDeExito(
        await registrarMovimientoFondoReservaAction({
          tipo_movimiento: "APORTE",
          monto: 300_000,
          anio: 2027,
          socio_id: S2,
        }),
      ).saldo_resultante,
    ).toBe(saldoInicial + 300_000);

    expect(
      datosDeExito(
        await registrarMovimientoFondoReservaAction({
          tipo_movimiento: "USO",
          monto: 100_000,
          anio: 2027,
        }),
      ).saldo_resultante,
    ).toBe(saldoInicial + 300_000 - 100_000);

    const ajuste = datosDeExito(
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "AJUSTE",
        monto: -50_000,
        anio: 2027,
        fecha: "2027-02-10",
        observaciones: "Ajuste por conciliación bancaria",
      }),
    );
    expect(ajuste.saldo_resultante).toBe(saldoInicial + 300_000 - 100_000 - 50_000);
    expect(ajuste.tipo_movimiento).toBe("AJUSTE");

    const ultimaFila = entorno.ssr.inserciones[2]?.filas[0];
    expect(ultimaFila).toMatchObject({
      tipo_movimiento: "AJUSTE",
      monto: -50_000,
      anio: 2027,
      fecha: "2027-02-10",
      observaciones: "Ajuste por conciliación bancaria",
    });
    expect(ultimaFila && "fecha" in ultimaFila).toBe(true);
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("normaliza socio_id ausente a null para movimientos generales del fondo", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({ fondoReserva: reservaBase });

    datosDeExito(
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "APORTE",
        monto: 50_000,
        anio: 2027,
      }),
    );
    expect(entorno.ssr.inserciones[0]?.filas[0]?.socio_id).toBeNull();
  });

  it("bloquea USO o AJUSTE que dejarían el fondo de reserva en negativo", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({ fondoReserva: reservaBase });

    const usoExcesivo = mensajeDeError(
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "USO",
        monto: 2_200_001,
        anio: 2027,
      }),
    );
    expect(usoExcesivo).toMatch(/saldo/i);

    mensajeDeError(
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "AJUSTE",
        monto: -2_200_001,
        anio: 2027,
      }),
    );
    expect(totalInserciones(entorno.ssr)).toBe(0);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza signos inválidos, monto cero en AJUSTE, tipos desconocidos o socio_id inexistente", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const entorno = prepararEntorno({ fondoReserva: reservaBase });

    const invalidos = [
      { tipo_movimiento: "APORTE", monto: 0, anio: 2027 },
      { tipo_movimiento: "USO", monto: -100, anio: 2027 },
      { tipo_movimiento: "AJUSTE", monto: 0, anio: 2027 },
      { tipo_movimiento: "OTRO", monto: 100, anio: 2027 },
      { tipo_movimiento: "APORTE", monto: 100.5, anio: 2027 },
      {
        tipo_movimiento: "APORTE",
        monto: 1000,
        anio: 2027,
        socio_id: "77777777-7777-4777-8777-777777777777",
      },
    ];

    for (const entrada of invalidos) {
      mensajeDeError(await registrarMovimientoFondoReservaAction(entrada));
    }
    expect(totalInserciones(entorno.ssr)).toBe(0);
  });

  it("convierte errores de INSERT de fondo_reserva en español", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    prepararEntorno({
      fondoReserva: reservaBase,
      erroresInsert: {
        fondo_reserva: { message: "fk constraint failed", code: "23503" },
      },
    });

    mensajeDeError(
      await registrarMovimientoFondoReservaAction({
        tipo_movimiento: "APORTE",
        monto: 10_000,
        anio: 2027,
      }),
    );
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("getMisAportesAction", () => {
  it("devuelve solo los aportes propios ordenados del más reciente al más antiguo con total entero COP", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("SOCIO", { socioId: S2 }));
    const entorno = prepararEntorno({
      aportes: [
        { id: A1, socio_id: S2, anio: 2025, mes: 12, tipo: "MENSUAL", monto: "150000", fecha_pago: "2025-12-01", observaciones: null },
        { id: A2, socio_id: S2, anio: 2026, mes: 1, tipo: "MENSUAL", monto: 150_000, fecha_pago: "2026-01-05", observaciones: "Enero" },
        { id: "a3", socio_id: S2, anio: 2026, mes: 1, tipo: "IGUALACION", monto: "200000", fecha_pago: "2026-01-10", observaciones: null },
        { id: "a4", socio_id: S1, anio: 2026, mes: 3, tipo: "MENSUAL", monto: 150_000, fecha_pago: "2026-03-01", observaciones: null },
      ],
    });

    const datos = datosDeExito(await getMisAportesAction());

    expect(datos.total_aportes).toBe(500_000);
    expect(datos.aportes.map((a) => a.id)).toEqual(["a3", A2, A1]);
    for (const item of datos.aportes) {
      expect(item.socio_id).toBe(S2);
      expect(typeof item.monto).toBe("number");
    }
    const consultaAportes = entorno.ssr.consultas.find((c) => c.tabla === "aportes");
    expect(consultaAportes?.filtrosEq).toContainEqual(["socio_id", S2]);
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("permite a ADMIN consultar sus propios aportes vía cliente RLS y devuelve lista vacía con total 0 si no hay filas", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN", { socioId: S1 }));
    prepararEntorno({
      aportes: [
        { id: A1, socio_id: S2, anio: 2026, mes: 1, tipo: "MENSUAL", monto: 150_000, fecha_pago: "2026-01-05", observaciones: null },
      ],
    });
    expect(datosDeExito(await getMisAportesAction())).toEqual({
      aportes: [],
      total_aportes: 0,
    });
  });

  it("convierte errores de consulta en mensaje en español sin lanzar excepción", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("SOCIO", { socioId: S1 }));
    prepararEntorno({ erroresSelect: { aportes: { message: "db down" } } });
    mensajeDeError(await getMisAportesAction());
  });
});

describe("getResumenCooperativaAction", () => {
  it("devuelve solo los 5 totales agregados calculados con calcularResumenCooperativa usando el cliente admin", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(
      sesion("SOCIO", { socioId: S2, esComite: true }),
    );
    const entorno = prepararEntorno({
      aportes: [{ monto: 14_760_000 }, { monto: 14_760_000 }, { monto: "50000" }].map((f, i) => ({ id: `ap-${i}`, ...f })),
      prestamos: [
        { id: "p1", monto_solicitado: 5_000_000, saldo_capital: 3_000_000, estado: "ACTIVO", fecha_desembolso: "2026-01-15" },
        { id: "p2", monto_solicitado: 2_000_000, saldo_capital: 1_500_000, estado: "EN_MORA", fecha_desembolso: "2026-02-10" },
        { id: "p3", monto_solicitado: 4_000_000, saldo_capital: 4_000_000, estado: "PENDIENTE_APROBACION", fecha_desembolso: null },
        { id: "p4", monto_solicitado: 1_000_000, saldo_capital: 0, estado: "CANCELADO", fecha_desembolso: "2025-05-01" },
      ],
      pagos: [
        { id: "g1", abono_capital: 1_500_000, pago_intereses: 250_000 },
        { id: "g2", abono_capital: 500_000, pago_intereses: 50_000 },
      ],
      fondoReserva: [
        { id: "f1", monto: 2_400_000, tipo_movimiento: "APORTE" },
        { id: "f2", monto: 200_000, tipo_movimiento: "USO" },
        { id: "f3", monto: -50_000, tipo_movimiento: "AJUSTE" },
      ],
    });

    const resultado = await getResumenCooperativaAction();
    const resumen = datosDeExito(resultado);

    expect(resumen).toEqual({
      total_aportes: 29_570_000,
      cartera_activa: 4_500_000,
      intereses_cobrados: 300_000,
      fondo_reserva: 2_150_000,
      efectivo_disponible: 21_720_000,
    });
    expect(Object.keys(resumen).sort()).toEqual(
      [
        "cartera_activa",
        "efectivo_disponible",
        "fondo_reserva",
        "intereses_cobrados",
        "total_aportes",
      ].sort(),
    );
    expect(mocks.createAdminSupabaseClient).toHaveBeenCalledTimes(1);
    expect(entorno.admin.consultas.length).toBeGreaterThanOrEqual(4);
  });

  it("pagina con range para no truncar el total de aportes en el límite de 1000 filas de PostgREST (seed: 2.016 filas)", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const filasAportes = Array.from({ length: 2_500 }, (_, indice) => ({
      id: `aport-${String(indice).padStart(6, "0")}`,
      monto: 150_000,
    }));
    const entorno = prepararEntorno({ aportes: filasAportes });

    const resumen = datosDeExito(await getResumenCooperativaAction());
    expect(resumen.total_aportes).toBe(2_500 * 150_000);

    const rangosAportes = entorno.admin.consultas
      .filter((c) => c.tabla === "aportes")
      .map((c) => c.rango);
    expect(rangosAportes).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("convierte errores de tablas y fallos al crear el cliente admin en mensajes españoles sin lanzar", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("SOCIO"));
    prepararEntorno({
      erroresSelect: { prestamos: { message: "permission denied" } },
    });
    mensajeDeError(await getResumenCooperativaAction());

    mocks.createAdminSupabaseClient.mockImplementation(() => {
      throw new Error("Falta configurar SUPABASE_SERVICE_ROLE_KEY");
    });
    mensajeDeError(await getResumenCooperativaAction());
  });
});

describe("getChecklistAportesMensualesAction", () => {
  it("ADMIN obtiene filas ordenadas por nombre y cuota sugerida del año", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    prepararEntorno({
      aportes: [
        { id: A1, socio_id: S3, anio: 2027, mes: 3, tipo: "MENSUAL", monto: 150_000, fecha_pago: "2027-03-04", observaciones: null },
        { id: A2, socio_id: S1, anio: 2027, mes: 3, tipo: "IGUALACION", monto: 500_000, fecha_pago: "2027-03-02", observaciones: null },
      ],
    });

    const datos = datosDeExito(
      await getChecklistAportesMensualesAction("2027", "3"),
    );

    expect(datos.anio).toBe(2027);
    expect(datos.mes).toBe(3);
    expect(datos.cuota_sugerida).toBe(150_000);
    expect(datos.socios.map((s) => s.socio_id)).toEqual([S2, S3, S1]);
    expect(datos.socios.find((s) => s.socio_id === S3)).toMatchObject({
      pagado: true,
      aporte_id: A1,
      monto: 150_000,
      fecha_pago: "2027-03-04",
    });
    expect(datos.socios.find((s) => s.socio_id === S1)).toMatchObject({
      pagado: false,
      aporte_id: null,
      monto: null,
      fecha_pago: null,
    });
    expect(datos.total_pagados).toBe(1);
    expect(datos.total_pendientes).toBe(2);
  });

  it("rechaza período inválido antes de abrir conexión a base de datos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    mensajeDeError(await getChecklistAportesMensualesAction(2027, 13));
    mensajeDeError(await getChecklistAportesMensualesAction(2010, 1));
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
  });
});

describe("getMovimientosFondoReservaAction", () => {
  it("devuelve movimientos ordenados de más reciente a más antiguo limitados al número solicitado con montos numéricos", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    const filas = Array.from({ length: 25 }, (_, i) => ({
      id: `mov-${String(i).padStart(3, "0")}`,
      socio_id: i % 2 === 0 ? S1 : null,
      anio: 2026,
      monto: String(10_000 + i),
      tipo_movimiento: i % 3 === 0 ? "USO" : "APORTE",
      fecha: `2026-01-${String((i % 28) + 1).padStart(2, "0")}`,
      created_at: `2026-01-01T10:${String(i).padStart(2, "0")}:00Z`,
      observaciones: `Movimiento ${i}`,
    }));
    prepararEntorno({ fondoReserva: filas });

    const datos = datosDeExito(await getMovimientosFondoReservaAction(5));
    expect(datos.movimientos).toHaveLength(5);
    const fechas = datos.movimientos.map((m) => m.fecha);
    expect(fechas).toEqual([...fechas].sort((a, b) => b.localeCompare(a)));
    for (const mov of datos.movimientos) {
      expect(typeof mov.monto).toBe("number");
      expect(["APORTE", "USO", "AJUSTE"]).toContain(mov.tipo_movimiento);
    }
  });

  it("rechaza límite inválido y errores de consulta con mensajes en español", async () => {
    mocks.obtenerSesionActual.mockResolvedValue(sesion("ADMIN"));
    mensajeDeError(await getMovimientosFondoReservaAction(0));

    prepararEntorno({
      erroresSelect: { fondo_reserva: { message: "read error" } },
    });
    mensajeDeError(await getMovimientosFondoReservaAction());
  });
});

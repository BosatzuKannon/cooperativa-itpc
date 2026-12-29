import { beforeEach, describe, expect, it, vi } from "vitest";
import { hashSync } from "bcryptjs";

import type { RolUsuario } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  createAdminSupabaseClient: vi.fn(),
  createServerSupabaseClient: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabaseClient: mocks.createAdminSupabaseClient,
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

import {
  checkCedulaAction,
  loginWithCedulaAction,
  logoutAction,
} from "./auth";

const HASH_PIN_1234 = hashSync("1234", 4);
const HASH_PIN_1234_2A = HASH_PIN_1234.replace(/^\$2[ab]\$/, "$2a$");

interface PerfilFixture {
  id: string;
  socio_id: string;
  rol: string;
  pin_hash: string | null;
  es_comite: boolean;
}

interface OpcionesMock {
  socio?: { id: string; identificacion: string } | null;
  socioError?: { message: string } | null;
  perfil?: PerfilFixture | null;
  perfilError?: { message: string } | null;
}

function crearCadena(resultado: {
  data: unknown;
  error: { message: string } | null;
}) {
  const cadena = {
    select: vi.fn(() => cadena),
    eq: vi.fn(() => cadena),
    maybeSingle: vi.fn(async () => resultado),
  };
  return cadena;
}

function crearMockBaseDeDatos(opciones: OpcionesMock) {
  const cadenas: Record<string, ReturnType<typeof crearCadena>> = {};
  const from = vi.fn((tabla: string) => {
    const resultado =
      tabla === "socios"
        ? {
            data: opciones.socio === undefined ? null : opciones.socio,
            error: opciones.socioError ?? null,
          }
        : {
            data: opciones.perfil === undefined ? null : opciones.perfil,
            error: opciones.perfilError ?? null,
          };
    const cadena = crearCadena(resultado);
    cadenas[tabla] = cadena;
    return cadena;
  });
  return { from, cadenas };
}

function configurarLoginExitoso(overrides?: {
  rol?: RolUsuario;
  esComite?: boolean;
  pinHash?: string | null;
  identificacion?: string;
  authUserId?: string;
  verifyOtpUserId?: string;
}) {
  const rol = overrides?.rol ?? "USUARIO";
  const esComite = overrides?.esComite ?? false;
  const identificacion = overrides?.identificacion ?? "1000000099";
  const authUserId = overrides?.authUserId ?? "auth-user-1";
  const pinHash =
    overrides?.pinHash !== undefined
      ? overrides.pinHash
      : rol === "USUARIO"
        ? null
        : HASH_PIN_1234;

  const socio = { id: "socio-1", identificacion };
  const perfil: PerfilFixture = {
    id: authUserId,
    socio_id: "socio-1",
    rol,
    pin_hash: pinHash,
    es_comite: esComite,
  };

  const db = crearMockBaseDeDatos({ socio, perfil });
  const getUserById = vi.fn(async () => ({
    data: { user: { id: authUserId, email: "persona@demo.cooperativa.local" } },
    error: null,
  }));
  const generateLink = vi.fn(async () => ({
    data: {
      properties: { hashed_token: "token-hash-generado", verification_type: "magiclink" },
      user: { id: authUserId, email: "persona@demo.cooperativa.local" },
    },
    error: null,
  }));
  const verifyOtp = vi.fn(async () => ({
    data: {
      session: { access_token: "jwt", refresh_token: "refresh" },
      user: {
        id: overrides?.verifyOtpUserId ?? authUserId,
        email: "persona@demo.cooperativa.local",
      },
    },
    error: null,
  }));
  const signOut = vi.fn(async () => ({ error: null }));

  const adminClient = {
    from: db.from,
    auth: { admin: { getUserById, generateLink } },
  };
  const serverClient = { auth: { verifyOtp, signOut } };

  mocks.createAdminSupabaseClient.mockReturnValue(adminClient);
  mocks.createServerSupabaseClient.mockResolvedValue(serverClient);

  return {
    socio,
    perfil,
    db,
    adminClient,
    getUserById,
    generateLink,
    verifyOtp,
    signOut,
  };
}

function esperarMensajeError(resultado: { error?: string }): string {
  expect(resultado.error).toBeDefined();
  expect(typeof resultado.error).toBe("string");
  const mensaje = resultado.error ?? "";
  expect(mensaje.length).toBeGreaterThan(10);
  expect(mensaje).not.toMatch(/invalid login credentials|duplicate key|fetch failed|auth\/v1/i);
  return mensaje;
}

describe("checkCedulaAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(["", "1234", "abcde", "12ab45", "1234567890123456"])(
    "rechaza formato de cédula inválido %j en español sin consultar la base de datos",
    async (cedulaInvalida) => {
      const resultado = await checkCedulaAction(cedulaInvalida);
      expect(resultado.exists).toBe(false);
      expect(resultado.requiresPin).toBe(false);
      esperarMensajeError(resultado);
      expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
    },
  );

  it("devuelve exists=true y requiresPin=false para USUARIO (sin exponer pin_hash ni datos privados)", async () => {
    configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    const resultado = await checkCedulaAction("1000000099");
    expect(resultado).toEqual({ exists: true, requiresPin: false });
    expect(Object.keys(resultado).sort()).toEqual(["exists", "requiresPin"]);
  });

  it("devuelve requiresPin=true para SOCIO", async () => {
    configurarLoginExitoso({ rol: "SOCIO", identificacion: "1000000002" });
    expect(await checkCedulaAction("1000000002")).toEqual({
      exists: true,
      requiresPin: true,
    });
  });

  it("devuelve requiresPin=true para ADMIN y recorta espacios en la cédula", async () => {
    const ctx = configurarLoginExitoso({ rol: "ADMIN", identificacion: "1000000001" });
    expect(await checkCedulaAction("  1000000001  ")).toEqual({
      exists: true,
      requiresPin: true,
    });
    expect(ctx.db.cadenas["socios"]?.eq).toHaveBeenCalledWith(
      "identificacion",
      "1000000001",
    );
  });

  it("devuelve exists=false cuando la cédula no está registrada en socios", async () => {
    const db = crearMockBaseDeDatos({ socio: null, perfil: null });
    mocks.createAdminSupabaseClient.mockReturnValue({ from: db.from });
    const resultado = await checkCedulaAction("1000000999");
    expect(resultado).toEqual({ exists: false, requiresPin: false });
    expect(db.from).not.toHaveBeenCalledWith("perfiles");
  });

  it("devuelve exists=false si existe en socios pero no tiene perfil asociado", async () => {
    const db = crearMockBaseDeDatos({
      socio: { id: "s-1", identificacion: "1000000005" },
      perfil: null,
    });
    mocks.createAdminSupabaseClient.mockReturnValue({ from: db.from });
    expect(await checkCedulaAction("1000000005")).toEqual({
      exists: false,
      requiresPin: false,
    });
  });

  it("devuelve exists=false ante un rol desconocido en base de datos", async () => {
    configurarLoginExitoso({ rol: "USUARIO" });
    const db = crearMockBaseDeDatos({
      socio: { id: "socio-1", identificacion: "1000000099" },
      perfil: {
        id: "u1",
        socio_id: "socio-1",
        rol: "SUPERADMIN",
        pin_hash: null,
        es_comite: false,
      },
    });
    mocks.createAdminSupabaseClient.mockReturnValue({ from: db.from });
    expect(await checkCedulaAction("1000000099")).toEqual({
      exists: false,
      requiresPin: false,
    });
  });

  it("devuelve un error en español cuando falla la consulta a base de datos", async () => {
    const db = crearMockBaseDeDatos({
      socioError: { message: "connection refused ECONNREFUSED" },
    });
    mocks.createAdminSupabaseClient.mockReturnValue({ from: db.from });
    const resultado = await checkCedulaAction("1000000002");
    expect(resultado.exists).toBe(false);
    expect(resultado.requiresPin).toBe(false);
    esperarMensajeError(resultado);
  });
});

describe("loginWithCedulaAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("USUARIO inicia sesión solo con cédula y redirige a /usuario", async () => {
    const ctx = configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    await expect(loginWithCedulaAction("1000000099")).rejects.toThrow(
      "NEXT_REDIRECT:/usuario",
    );
    expect(ctx.generateLink).toHaveBeenCalledWith({
      type: "magiclink",
      email: "persona@demo.cooperativa.local",
    });
    expect(ctx.verifyOtp).toHaveBeenCalledWith({
      token_hash: "token-hash-generado",
      type: "magiclink",
    });
    expect(mocks.redirect).toHaveBeenCalledWith("/usuario");
  });

  it("SOCIO sin comité inicia sesión con cédula + PIN correcto y redirige a /socio", async () => {
    const ctx = configurarLoginExitoso({
      rol: "SOCIO",
      esComite: false,
      identificacion: "1000000004",
    });
    await expect(loginWithCedulaAction("1000000004", "1234")).rejects.toThrow(
      "NEXT_REDIRECT:/socio",
    );
    expect(ctx.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("SOCIO del comité inicia sesión con PIN correcto y redirige a /comite", async () => {
    configurarLoginExitoso({
      rol: "SOCIO",
      esComite: true,
      identificacion: "1000000002",
    });
    await expect(loginWithCedulaAction("1000000002", "1234")).rejects.toThrow(
      "NEXT_REDIRECT:/comite",
    );
  });

  it("ADMIN inicia sesión con PIN correcto y redirige a /admin", async () => {
    configurarLoginExitoso({
      rol: "ADMIN",
      esComite: true,
      identificacion: "1000000001",
    });
    await expect(loginWithCedulaAction("1000000001", "1234")).rejects.toThrow(
      "NEXT_REDIRECT:/admin",
    );
  });

  it("verifica hashes bcrypt generados por PostgreSQL pgcrypto (prefijo $2a$)", async () => {
    configurarLoginExitoso({
      rol: "SOCIO",
      esComite: false,
      identificacion: "1000000005",
      pinHash: HASH_PIN_1234_2A,
    });
    await expect(loginWithCedulaAction("1000000005", "1234")).rejects.toThrow(
      "NEXT_REDIRECT:/socio",
    );
  });

  it("rechaza cédula con formato inválido antes de consultar Supabase", async () => {
    const resultado = await loginWithCedulaAction("abc123", "1234");
    esperarMensajeError(resultado);
    expect(mocks.createAdminSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rechaza una cédula no registrada con mensaje en español y sin crear sesión", async () => {
    const db = crearMockBaseDeDatos({ socio: null, perfil: null });
    mocks.createAdminSupabaseClient.mockReturnValue({ from: db.from });
    const resultado = await loginWithCedulaAction("1000000888", "1234");
    const mensaje = esperarMensajeError(resultado);
    expect(mensaje).toMatch(/cédula|registrad/i);
    expect(mocks.createServerSupabaseClient).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "12", "12345", "abcd"])(
    "exige PIN válido de 4 dígitos para SOCIO y ADMIN (recibido %j) sin crear sesión",
    async (pinInvalido) => {
      const ctx = configurarLoginExitoso({ rol: "SOCIO", identificacion: "1000000002" });
      const resultado = await loginWithCedulaAction("1000000002", pinInvalido);
      const mensaje = esperarMensajeError(resultado);
      expect(mensaje).toMatch(/PIN/i);
      expect(ctx.generateLink).not.toHaveBeenCalled();
      expect(ctx.verifyOtp).not.toHaveBeenCalled();
      expect(mocks.redirect).not.toHaveBeenCalled();
    },
  );

  it("rechaza PIN incorrecto para SOCIO con mensaje en español antes de crear la sesión", async () => {
    const ctx = configurarLoginExitoso({ rol: "SOCIO", identificacion: "1000000002" });
    const resultado = await loginWithCedulaAction("1000000002", "9999");
    const mensaje = esperarMensajeError(resultado);
    expect(mensaje).toMatch(/PIN/);
    expect(mensaje).toMatch(/incorrect/i);
    expect(ctx.getUserById).not.toHaveBeenCalled();
    expect(ctx.generateLink).not.toHaveBeenCalled();
    expect(ctx.verifyOtp).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("rechaza PIN incorrecto para ADMIN sin crear sesión", async () => {
    const ctx = configurarLoginExitoso({ rol: "ADMIN", identificacion: "1000000001" });
    const resultado = await loginWithCedulaAction("1000000001", "0000");
    esperarMensajeError(resultado);
    expect(ctx.verifyOtp).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("informa en español si una cuenta SOCIO/ADMIN no tiene pin_hash configurado", async () => {
    const ctx = configurarLoginExitoso({
      rol: "SOCIO",
      identificacion: "1000000002",
      pinHash: null,
    });
    const resultado = await loginWithCedulaAction("1000000002", "1234");
    esperarMensajeError(resultado);
    expect(ctx.verifyOtp).not.toHaveBeenCalled();
  });

  it("falla de forma segura si el usuario de auth.users no existe o no tiene correo", async () => {
    const ctx = configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    ctx.getUserById.mockResolvedValueOnce({
      data: { user: null },
      error: { message: "User not found" },
    } as never);
    const resultado = await loginWithCedulaAction("1000000099");
    esperarMensajeError(resultado);
    expect(ctx.generateLink).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("aborta si generateLink genera un token para otro usuario distinto al perfil verificado", async () => {
    const ctx = configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    ctx.generateLink.mockResolvedValueOnce({
      data: {
        properties: { hashed_token: "token-otro" },
        user: { id: "otro-usuario", email: "otro@demo.local" },
      },
      error: null,
    } as never);
    const resultado = await loginWithCedulaAction("1000000099");
    esperarMensajeError(resultado);
    expect(ctx.verifyOtp).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("devuelve error en español cuando verifyOtp falla y no redirige", async () => {
    const ctx = configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    ctx.verifyOtp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: "Token has expired or is invalid" },
    } as never);
    const resultado = await loginWithCedulaAction("1000000099");
    esperarMensajeError(resultado);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("cierra sesión y no redirige si verifyOtp devuelve una identidad distinta a la verificada", async () => {
    const ctx = configurarLoginExitoso({
      rol: "ADMIN",
      identificacion: "1000000001",
      verifyOtpUserId: "identidad-ajena",
    });
    const resultado = await loginWithCedulaAction("1000000001", "1234");
    esperarMensajeError(resultado);
    expect(ctx.signOut).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("convierte excepciones inesperadas del servidor en un mensaje en español", async () => {
    mocks.createAdminSupabaseClient.mockImplementation(() => {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY missing");
    });
    const resultado = await loginWithCedulaAction("1000000099");
    esperarMensajeError(resultado);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("no captura ni transforma el error NEXT_REDIRECT de redirect()", async () => {
    mocks.redirect.mockImplementationOnce(() => {
      throw new Error("NEXT_REDIRECT;push;/usuario;307;");
    });
    configurarLoginExitoso({ rol: "USUARIO", identificacion: "1000000099" });
    await expect(loginWithCedulaAction("1000000099")).rejects.toThrow(
      "NEXT_REDIRECT;push;/usuario;307;",
    );
  });
});

describe("logoutAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("cierra la sesión en Supabase y redirige a /", async () => {
    const signOut = vi.fn(async () => ({ error: null }));
    mocks.createServerSupabaseClient.mockResolvedValue({ auth: { signOut } });
    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });

  it("redirige a / incluso si signOut falla por red, sin propagar excepción cruda", async () => {
    const signOut = vi.fn(async () => {
      throw new Error("fetch failed ENOTFOUND supabase.co");
    });
    mocks.createServerSupabaseClient.mockResolvedValue({ auth: { signOut } });
    await expect(logoutAction()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });
});

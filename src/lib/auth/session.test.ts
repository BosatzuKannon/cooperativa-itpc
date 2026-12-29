import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServerSupabaseClient: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: mocks.createServerSupabaseClient,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

import { obtenerSesionActual, requerirRolParaRuta, requerirSesion } from "./session";

function crearClienteConTablas(tablas: Record<string, unknown>, usuario: unknown) {
  return {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: usuario },
        error: usuario ? null : { message: "Sin sesión" },
      })),
    },
    from: vi.fn((tabla: string) => {
      const resultado = tablas[tabla] ?? { data: null, error: null };
      const cadena = {
        select: vi.fn(() => cadena),
        eq: vi.fn(() => cadena),
        maybeSingle: vi.fn(async () => resultado),
      };
      return cadena;
    }),
  };
}

describe("session helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("devuelve null cuando no hay usuario autenticado en Supabase Auth", async () => {
    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas({}, null),
    );
    expect(await obtenerSesionActual()).toBeNull();
  });

  it("obtiene el perfil y nombre del socio usando el cliente con RLS del usuario", async () => {
    const cliente = crearClienteConTablas(
      {
        perfiles: {
          data: { socio_id: "socio-1", rol: "SOCIO", es_comite: true },
          error: null,
        },
        socios: {
          data: { nombre_completo: "María Fernanda Ríos" },
          error: null,
        },
      },
      { id: "perfil-1" },
    );
    mocks.createServerSupabaseClient.mockResolvedValue(cliente);

    const sesion = await obtenerSesionActual();
    expect(sesion).toEqual({
      userId: "perfil-1",
      socioId: "socio-1",
      nombreCompleto: "María Fernanda Ríos",
      rol: "SOCIO",
      esComite: true,
    });
    expect(cliente.from).toHaveBeenCalledWith("perfiles");
    expect(cliente.from).toHaveBeenCalledWith("socios");
  });

  it("devuelve null si el perfil no existe o el rol en base de datos no es válido", async () => {
    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas(
        { perfiles: { data: null, error: null } },
        { id: "perfil-1" },
      ),
    );
    expect(await obtenerSesionActual()).toBeNull();

    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas(
        {
          perfiles: {
            data: { socio_id: "s1", rol: "SUPERUSUARIO", es_comite: false },
            error: null,
          },
        },
        { id: "perfil-1" },
      ),
    );
    expect(await obtenerSesionActual()).toBeNull();
  });

  it("requerirSesion redirige a / cuando no hay sesión válida", async () => {
    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas({}, null),
    );
    await expect(requerirSesion()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(mocks.redirect).toHaveBeenCalledWith("/");
  });

  it("requerirRolParaRuta redirige al panel propio del usuario si intenta entrar a otro rol", async () => {
    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas(
        {
          perfiles: {
            data: { socio_id: "s1", rol: "USUARIO", es_comite: false },
            error: null,
          },
          socios: { data: { nombre_completo: "Carlos Pérez" }, error: null },
        },
        { id: "perfil-u1" },
      ),
    );
    await expect(requerirRolParaRuta("/admin")).rejects.toThrow(
      "NEXT_REDIRECT:/usuario",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/usuario");
  });

  it("requerirRolParaRuta permite continuar a un ADMIN en /admin", async () => {
    mocks.createServerSupabaseClient.mockResolvedValue(
      crearClienteConTablas(
        {
          perfiles: {
            data: { socio_id: "s1", rol: "ADMIN", es_comite: true },
            error: null,
          },
          socios: { data: { nombre_completo: "Laura Gómez" }, error: null },
        },
        { id: "perfil-a1" },
      ),
    );
    const sesion = await requerirRolParaRuta("/admin");
    expect(sesion.rol).toBe("ADMIN");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});

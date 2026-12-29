import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mocks.createServerClient,
}));

import { proxy, config } from "./proxy";

interface ResultadoPerfil {
  data: { rol: string; es_comite: boolean } | null;
  error: { message: string } | null;
}

function configurarClienteSupabase(opciones: {
  user: { id: string } | null;
  perfil?: ResultadoPerfil["data"];
  escribeCookie?: boolean;
}) {
  mocks.getUser.mockImplementation(async () => {
    if (opciones.escribeCookie) {
      const llamada = mocks.createServerClient.mock.calls.at(-1) as unknown[];
      const opcionesCliente = llamada?.[2] as {
        cookies: {
          setAll: (
            cookies: Array<{
              name: string;
              value: string;
              options: Record<string, unknown>;
            }>,
            headers: Record<string, string>,
          ) => void;
        };
      };
      opcionesCliente.cookies.setAll(
        [{ name: "sb-token-refrescado", value: "valor", options: { path: "/" } }],
        { "Cache-Control": "private, no-store" },
      );
    }
    return { data: { user: opciones.user }, error: opciones.user ? null : { message: "sin sesión" } };
  });

  mocks.from.mockImplementation(() => {
    const cadena = {
      select: () => cadena,
      eq: () => cadena,
      maybeSingle: async () => ({
        data: opciones.perfil ?? null,
        error: null,
      }),
    };
    return cadena;
  });

  mocks.createServerClient.mockImplementation(() => ({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  }));
}

describe("proxy de autenticación y autorización por rol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proxy-test.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("configura un matcher que excluye archivos estáticos", () => {
    expect(Array.isArray(config.matcher)).toBe(true);
    expect(config.matcher.length).toBeGreaterThan(0);
  });

  it("bloquea rutas protegidas para usuarios sin sesión y los redirige a /", async () => {
    configurarClienteSupabase({ user: null });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/admin"));
    expect(respuesta.status).toBe(307);
    expect(new URL(respuesta.headers.get("location") ?? "").pathname).toBe("/");
  });

  it("permite entrar a / cuando no hay sesión", async () => {
    configurarClienteSupabase({ user: null });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/"));
    expect(respuesta.headers.get("location")).toBeNull();
  });

  it("redirige a usuarios autenticados desde / hacia su panel de rol", async () => {
    configurarClienteSupabase({
      user: { id: "u-admin" },
      perfil: { rol: "ADMIN", es_comite: true },
    });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/"));
    expect(new URL(respuesta.headers.get("location") ?? "").pathname).toBe("/admin");
  });

  it("impide que un USUARIO externo entre a /admin y lo envía a /usuario", async () => {
    configurarClienteSupabase({
      user: { id: "u-ext" },
      perfil: { rol: "USUARIO", es_comite: false },
    });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/admin"));
    expect(new URL(respuesta.headers.get("location") ?? "").pathname).toBe(
      "/usuario",
    );
  });

  it("impide que un SOCIO sin comité entre a /comite y lo envía a /socio", async () => {
    configurarClienteSupabase({
      user: { id: "u-socio" },
      perfil: { rol: "SOCIO", es_comite: false },
    });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/comite"));
    expect(new URL(respuesta.headers.get("location") ?? "").pathname).toBe(
      "/socio",
    );
  });

  it("permite a un SOCIO del comité entrar a /comite", async () => {
    configurarClienteSupabase({
      user: { id: "u-comite" },
      perfil: { rol: "SOCIO", es_comite: true },
    });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/comite"));
    expect(respuesta.headers.get("location")).toBeNull();
  });

  it("redirige a / si el usuario autenticado no tiene perfil válido", async () => {
    configurarClienteSupabase({ user: { id: "u-sin-perfil" }, perfil: null });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/admin"));
    expect(new URL(respuesta.headers.get("location") ?? "").pathname).toBe("/");
  });

  it("persiste en la respuesta las cookies de sesión renovadas y los headers no-cache", async () => {
    configurarClienteSupabase({
      user: { id: "u-admin" },
      perfil: { rol: "ADMIN", es_comite: false },
      escribeCookie: true,
    });
    const respuesta = await proxy(new NextRequest("http://localhost:3000/admin"));
    expect(respuesta.headers.get("set-cookie")).toContain("sb-token-refrescado");
    expect(respuesta.headers.get("cache-control")).toContain("no-store");
  });
});

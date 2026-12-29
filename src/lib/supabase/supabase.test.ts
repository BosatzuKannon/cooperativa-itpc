import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createBrowserClient: vi.fn(),
  createServerClient: vi.fn(),
  createSupabaseClient: vi.fn(),
  cookies: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: mocks.createBrowserClient,
  createServerClient: mocks.createServerClient,
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: mocks.createSupabaseClient,
}));
vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

import { createBrowserSupabaseClient } from "./client";
import { createAdminSupabaseClient } from "./admin";
import { createServerSupabaseClient } from "./server";

interface MetodosCookiesServidor {
  getAll: () => unknown;
  setAll: (
    cookies: Array<{
      name: string;
      value: string;
      options: Record<string, unknown>;
    }>,
  ) => void;
}

function obtenerOpcionesServidor(): {
  cookies: MetodosCookiesServidor;
} {
  const llamada = mocks.createServerClient.mock.calls[0] as unknown[] | undefined;
  return llamada?.[2] as { cookies: MetodosCookiesServidor };
}

describe("helpers de Supabase", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto-prueba.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-publica");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key-secreta");
    mocks.createBrowserClient.mockReturnValue({ cliente: "browser" });
    mocks.createServerClient.mockReturnValue({ cliente: "server" });
    mocks.createSupabaseClient.mockReturnValue({ cliente: "admin" });
    mocks.cookies.mockResolvedValue({
      getAll: () => [{ name: "sb-access-token", value: "jwt" }],
      set: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("createBrowserSupabaseClient", () => {
    it("usa únicamente la URL y la clave anónima públicas (nunca la service_role)", () => {
      const cliente = createBrowserSupabaseClient();
      expect(cliente).toEqual({ cliente: "browser" });
      expect(mocks.createBrowserClient).toHaveBeenCalledWith(
        "https://proyecto-prueba.supabase.co",
        "anon-key-publica",
      );
    });

    it("lanza un error en español si faltan variables públicas", () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
      expect(() => createBrowserSupabaseClient()).toThrow(
        /NEXT_PUBLIC_SUPABASE_ANON_KEY|variables.*Supabase/i,
      );
    });
  });

  describe("createAdminSupabaseClient", () => {
    it("crea el cliente de servidor con service_role sin persistir sesión", () => {
      const cliente = createAdminSupabaseClient();
      expect(cliente).toEqual({ cliente: "admin" });
      expect(mocks.createSupabaseClient).toHaveBeenCalledWith(
        "https://proyecto-prueba.supabase.co",
        "service-role-key-secreta",
        expect.objectContaining({
          auth: expect.objectContaining({
            persistSession: false,
            autoRefreshToken: false,
          }),
        }),
      );
    });

    it("falla de forma controlada en español si falta SUPABASE_SERVICE_ROLE_KEY", () => {
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
      expect(() => createAdminSupabaseClient()).toThrow(
        /SUPABASE_SERVICE_ROLE_KEY/,
      );
      expect(mocks.createSupabaseClient).not.toHaveBeenCalled();
    });
  });

  describe("createServerSupabaseClient", () => {
    it("conecta getAll y setAll con el almacén de cookies de Next.js", async () => {
      const cookieStore = {
        getAll: vi.fn(() => [{ name: "sb-cookie", value: "123" }]),
        set: vi.fn(),
      };
      mocks.cookies.mockResolvedValue(cookieStore);

      await createServerSupabaseClient();
      expect(mocks.createServerClient).toHaveBeenCalledWith(
        "https://proyecto-prueba.supabase.co",
        "anon-key-publica",
        expect.any(Object),
      );

      const opciones = obtenerOpcionesServidor();
      expect(opciones.cookies.getAll()).toEqual([
        { name: "sb-cookie", value: "123" },
      ]);
      opciones.cookies.setAll([
        { name: "sb-nueva", value: "valor", options: { path: "/" } },
      ]);
      expect(cookieStore.set).toHaveBeenCalledWith("sb-nueva", "valor", {
        path: "/",
      });
    });

    it("ignora de forma segura los fallos al escribir cookies en Server Components", async () => {
      const cookieStore = {
        getAll: vi.fn(() => []),
        set: vi.fn(() => {
          throw new Error("Cookies can only be modified in a Server Action");
        }),
      };
      mocks.cookies.mockResolvedValue(cookieStore);

      await createServerSupabaseClient();
      const opciones = obtenerOpcionesServidor();
      expect(() =>
        opciones.cookies.setAll([
          { name: "sb", value: "v", options: {} },
        ]),
      ).not.toThrow();
    });
  });
});

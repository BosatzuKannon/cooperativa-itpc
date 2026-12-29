import { describe, expect, it } from "vitest";

import { resolverAccesoRuta } from "./route-access";

describe("resolverAccesoRuta", () => {
  it("permite visitar la página de inicio de sesión cuando no hay sesión", () => {
    expect(
      resolverAccesoRuta({
        autenticado: false,
        rol: null,
        esComite: false,
        pathname: "/",
      }),
    ).toEqual({ tipo: "permitir" });
  });

  it("redirige al inicio de sesión (/) a visitantes sin sesión que intentan entrar a rutas protegidas", () => {
    for (const pathname of ["/usuario", "/socio", "/comite", "/admin", "/admin/socios"]) {
      expect(
        resolverAccesoRuta({
          autenticado: false,
          rol: null,
          esComite: false,
          pathname,
        }),
      ).toEqual({ tipo: "redirigir", destino: "/" });
    }
  });

  it("redirige a un usuario ya autenticado desde / hacia su panel según su rol", () => {
    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "USUARIO",
        esComite: false,
        pathname: "/",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/usuario" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "SOCIO",
        esComite: false,
        pathname: "/",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/socio" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "SOCIO",
        esComite: true,
        pathname: "/",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/comite" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "ADMIN",
        esComite: true,
        pathname: "/",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/admin" });
  });

  it("redirige a un usuario autenticado a su propio panel cuando intenta entrar a otro rol", () => {
    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "USUARIO",
        esComite: false,
        pathname: "/admin",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/usuario" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "SOCIO",
        esComite: false,
        pathname: "/comite",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/socio" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "ADMIN",
        esComite: true,
        pathname: "/socio",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/admin" });
  });

  it("permite a los usuarios autenticados entrar a su propia ruta", () => {
    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "ADMIN",
        esComite: true,
        pathname: "/admin",
      }),
    ).toEqual({ tipo: "permitir" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: "SOCIO",
        esComite: true,
        pathname: "/comite",
      }),
    ).toEqual({ tipo: "permitir" });
  });

  it("envía al inicio de sesión si hay sesión de Supabase pero el perfil no existe o no tiene rol válido", () => {
    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: null,
        esComite: false,
        pathname: "/usuario",
      }),
    ).toEqual({ tipo: "redirigir", destino: "/" });

    expect(
      resolverAccesoRuta({
        autenticado: true,
        rol: null,
        esComite: false,
        pathname: "/",
      }),
    ).toEqual({ tipo: "permitir" });
  });
});

import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
}));

vi.mock("@/app/actions/auth", () => ({
  logoutAction: vi.fn(async () => {}),
  loginWithCedulaAction: vi.fn(),
  checkCedulaAction: vi.fn(),
}));

import { AppShell } from "./app-shell";

describe("AppShell", () => {
  it("renderiza marca en español, nombre del usuario, etiqueta de rol, enlaces de navegación y botón Cerrar sesión", () => {
    const html = renderToString(
      createElement(
        AppShell,
        {
          nombreCompleto: "Ana María Torres",
          rol: "ADMIN",
          esComite: true,
        },
        createElement("main", null, "Contenido del panel"),
      ),
    );

    expect(html).toContain("Fondo ITPC");
    expect(html).toContain("Ana María Torres");
    expect(html).toContain("Administrador");
    expect(html).toContain("Cerrar sesión");
    expect(html).toContain("Votos Pendientes");
    expect(html).toContain("Socios");
    expect(html).toContain("Contenido del panel");
    expect(html).not.toMatch(/Logout|Sign out|Dashboard/i);
  });

  it("para USUARIO solo muestra enlaces permitidos y no expone secciones de socio o admin", () => {
    const html = renderToString(
      createElement(AppShell, {
        nombreCompleto: "Pedro Ramírez",
        rol: "USUARIO",
        esComite: false,
      }),
    );

    expect(html).toContain("Usuario");
    expect(html).toContain("Mis Préstamos");
    expect(html).toContain("Solicitar Préstamo");
    expect(html).not.toContain('href="/admin');
    expect(html).not.toContain('href="/socio');
    expect(html).not.toContain('href="/comite');
    expect(html).toContain("Cerrar sesión");
  });
});

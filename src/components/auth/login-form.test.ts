import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

vi.mock("@/app/actions/auth", () => ({
  checkCedulaAction: vi.fn(),
  loginWithCedulaAction: vi.fn(),
  logoutAction: vi.fn(),
}));

import { LoginForm } from "./login-form";

describe("LoginForm", () => {
  it("muestra primero solo el campo de cédula con etiquetas en español y sin pedir PIN de entrada", () => {
    const html = renderToString(createElement(LoginForm));

    expect(html).toContain('id="identificacion"');
    expect(html).toContain("Número de cédula");
    expect(html).toContain("Continuar");
    expect(html).toMatch(/inputmode="numeric"/i);
    expect(html).toMatch(/autocomplete="username"/i);
    expect(html).not.toContain('id="pin"');
    expect(html).not.toContain('type="password"');
    const textoVisible = html.replace(/<[^>]*>/g, " ");
    expect(textoVisible).not.toMatch(/Password|Sign in|Login|Username/i);
  });

  it("no filtra nombres de roles internos en inglés en la interfaz visible inicial", () => {
    const html = renderToString(createElement(LoginForm));
    expect(html).not.toMatch(/requiresPin|pin_hash|SUPABASE/);
  });
});

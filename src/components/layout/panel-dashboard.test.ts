import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import type { SesionUsuario } from "@/lib/auth/session";
import { PanelDashboard } from "./panel-dashboard";

function renderPanel(sesion: SesionUsuario): string {
  return renderToString(createElement(PanelDashboard, { sesion }));
}

describe("PanelDashboard por rol", () => {
  it("USUARIO solo ve sus préstamos y solicitar préstamo (sin aportes, resumen, comité ni admin)", () => {
    const html = renderPanel({
      userId: "u1",
      socioId: "s1",
      nombreCompleto: "Juan Pérez",
      rol: "USUARIO",
      esComite: false,
    });

    expect(html).toContain("Juan Pérez");
    expect(html).toContain("Mis Préstamos Activos");
    expect(html).toContain("Solicitar Nuevo Préstamo");
    expect(html).not.toContain('id="aportes"');
    expect(html).not.toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="votos-pendientes"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="novedades-socios"');
  });

  it("SOCIO ve aportes y resumen de cooperativa pero no votos ni funciones de ADMIN", () => {
    const html = renderPanel({
      userId: "u2",
      socioId: "s2",
      nombreCompleto: "Marta López",
      rol: "SOCIO",
      esComite: false,
    });

    expect(html).toContain('id="aportes"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="votos-pendientes"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="aportes-mensuales"');
  });

  it("SOCIO del comité incluye votos pendientes y todas las secciones de SOCIO sin ADMIN", () => {
    const html = renderPanel({
      userId: "u3",
      socioId: "s3",
      nombreCompleto: "Sofía Gómez",
      rol: "SOCIO",
      esComite: true,
    });

    expect(html).toContain("Socio del Comité");
    expect(html).toContain('id="votos-pendientes"');
    expect(html).toContain('id="aportes"');
    expect(html).toContain('id="resumen-cooperativa"');
    expect(html).not.toContain('id="crear-prestamo"');
    expect(html).not.toContain('id="novedades-socios"');
  });

  it("ADMIN incluye gestión de préstamos, aportes y socios, y votos solo si es_comite es true", () => {
    const base: SesionUsuario = {
      userId: "u4",
      socioId: "s4",
      nombreCompleto: "Carlos Mendoza",
      rol: "ADMIN",
      esComite: false,
    };

    const sinComite = renderPanel(base);
    expect(sinComite).toContain('id="crear-prestamo"');
    expect(sinComite).toContain('id="abonos-pagos"');
    expect(sinComite).toContain('id="historico-solicitudes"');
    expect(sinComite).toContain('id="aportes-mensuales"');
    expect(sinComite).toContain('id="novedades-socios"');
    expect(sinComite).not.toContain('id="votos-pendientes"');

    const conComite = renderPanel({ ...base, esComite: true });
    expect(conComite).toContain('id="votos-pendientes"');
  });
});

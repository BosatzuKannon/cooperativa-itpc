import { describe, expect, it } from "vitest";

import type { RolUsuario } from "@/lib/types";
import {
  esRutaPublica,
  obtenerEtiquetaRol,
  obtenerNavegacionPorRol,
  obtenerRutaInicioPorRol,
  obtenerSeccionesPorRol,
  puedeAccederRuta,
} from "./navigation";

describe("obtenerRutaInicioPorRol", () => {
  it.each([
    ["USUARIO", false, "/usuario"],
    ["SOCIO", false, "/socio"],
    ["SOCIO", true, "/comite"],
    ["ADMIN", false, "/admin"],
    ["ADMIN", true, "/admin"],
  ] as const)(
    "redirige a %s (es_comite=%s) hacia %s",
    (rol, esComite, esperado) => {
      expect(obtenerRutaInicioPorRol(rol, esComite)).toBe(esperado);
    },
  );
});

describe("obtenerEtiquetaRol", () => {
  it("devuelve etiquetas en español según rol y pertenencia al comité", () => {
    expect(obtenerEtiquetaRol("USUARIO", false)).toBe("Usuario");
    expect(obtenerEtiquetaRol("SOCIO", false)).toBe("Socio");
    expect(obtenerEtiquetaRol("SOCIO", true)).toBe("Socio del Comité");
    expect(obtenerEtiquetaRol("ADMIN", false)).toBe("Administrador");
    expect(obtenerEtiquetaRol("ADMIN", true)).toBe("Administrador");
  });
});

describe("esRutaPublica", () => {
  it("solo considera pública la página de inicio de sesión (/ )", () => {
    expect(esRutaPublica("/")).toBe(true);
    for (const ruta of ["/login", "/usuario", "/socio", "/comite", "/admin", "/admin/configuracion"]) {
      expect(esRutaPublica(ruta)).toBe(false);
    }
  });
});

describe("puedeAccederRuta", () => {
  const casos: Array<[RolUsuario, boolean, string, boolean]> = [
    ["USUARIO", false, "/", true],
    ["USUARIO", false, "/usuario", true],
    ["USUARIO", false, "/socio", false],
    ["USUARIO", false, "/comite", false],
    ["USUARIO", false, "/admin", false],
    ["USUARIO", false, "/ruta-inexistente", false],

    ["SOCIO", false, "/", true],
    ["SOCIO", false, "/socio", true],
    ["SOCIO", false, "/usuario", false],
    ["SOCIO", false, "/comite", false],
    ["SOCIO", false, "/admin", false],

    ["SOCIO", true, "/comite", true],
    ["SOCIO", true, "/socio", false],
    ["SOCIO", true, "/usuario", false],
    ["SOCIO", true, "/admin", false],

    ["ADMIN", true, "/admin", true],
    ["ADMIN", true, "/comite", true],
    ["ADMIN", true, "/socio", false],
    ["ADMIN", true, "/usuario", false],

    ["ADMIN", false, "/admin", true],
    ["ADMIN", false, "/comite", false],
    ["ADMIN", false, "/socio", false],

    ["ADMIN", true, "/administrar-externos", false],
    ["SOCIO", false, "/socios-publicos", false],
    ["USUARIO", false, "/usuarios-registrados", false],
  ];

  it.each(casos)(
    "rol=%s es_comite=%s ruta=%s acceso=%s",
    (rol, esComite, ruta, esperado) => {
      expect(puedeAccederRuta(rol, esComite, ruta)).toBe(esperado);
    },
  );
});

describe("obtenerSeccionesPorRol", () => {
  const idsAdmin = [
    "crear-prestamo",
    "abonos-pagos",
    "historico-solicitudes",
    "aportes-mensuales",
    "novedades-socios",
  ];

  it("USUARIO solo ve sus préstamos y solicitud de préstamo", () => {
    const ids = obtenerSeccionesPorRol("USUARIO", false).map((s) => s.id);
    expect(ids).toEqual(["prestamos", "solicitar-prestamo"]);
  });

  it("SOCIO agrega aportes e indicadores de la cooperativa, sin comité ni administración", () => {
    const ids = obtenerSeccionesPorRol("SOCIO", false).map((s) => s.id);
    expect(ids).toEqual([
      "prestamos",
      "solicitar-prestamo",
      "aportes",
      "resumen-cooperativa",
    ]);
  });

  it("SOCIO del comité incluye votos pendientes pero no funciones de ADMIN", () => {
    const secciones = obtenerSeccionesPorRol("SOCIO", true);
    const ids = secciones.map((s) => s.id);
    expect(ids).toContain("votos-pendientes");
    expect(ids).toContain("aportes");
    expect(ids).toContain("resumen-cooperativa");
    for (const idAdmin of idsAdmin) {
      expect(ids).not.toContain(idAdmin);
    }
  });

  it("ADMIN incluye todas las funciones administrativas y votos solo si es_comite es true", () => {
    const conComite = obtenerSeccionesPorRol("ADMIN", true).map((s) => s.id);
    const sinComite = obtenerSeccionesPorRol("ADMIN", false).map((s) => s.id);

    for (const idAdmin of idsAdmin) {
      expect(conComite).toContain(idAdmin);
      expect(sinComite).toContain(idAdmin);
    }
    expect(conComite).toContain("votos-pendientes");
    expect(sinComite).not.toContain("votos-pendientes");
  });

  it("no tiene secciones duplicadas y todas las etiquetas están en español", () => {
    const combinaciones: Array<[RolUsuario, boolean]> = [
      ["USUARIO", false],
      ["SOCIO", false],
      ["SOCIO", true],
      ["ADMIN", false],
      ["ADMIN", true],
    ];
    for (const [rol, esComite] of combinaciones) {
      const secciones = obtenerSeccionesPorRol(rol, esComite);
      expect(new Set(secciones.map((s) => s.id)).size).toBe(secciones.length);
      for (const s of secciones) {
        expect(s.titulo.trim().length).toBeGreaterThan(0);
        expect(s.etiquetaMenu.trim().length).toBeGreaterThan(0);
        expect(s.descripcion.trim().length).toBeGreaterThan(10);
        expect(`${s.titulo} ${s.etiquetaMenu}`).not.toMatch(
          /dashboard|logout|settings|loan|payment/i,
        );
      }
    }
  });
});

describe("obtenerNavegacionPorRol", () => {
  it("inicia con enlace al inicio del rol y enlaces internos válidos sin rutas rotas", () => {
    const combinaciones: Array<[RolUsuario, boolean]> = [
      ["USUARIO", false],
      ["SOCIO", false],
      ["SOCIO", true],
      ["ADMIN", false],
      ["ADMIN", true],
    ];
    for (const [rol, esComite] of combinaciones) {
      const base = obtenerRutaInicioPorRol(rol, esComite);
      const nav = obtenerNavegacionPorRol(rol, esComite);
      const idsSecciones = obtenerSeccionesPorRol(rol, esComite).map((s) => s.id);

      expect(nav[0]).toEqual({ etiqueta: "Inicio", href: base });
      expect(nav.length).toBe(idsSecciones.length + 1);

      for (const item of nav.slice(1)) {
        expect(item.href.startsWith(`${base}#`)).toBe(true);
        const hash = item.href.split("#")[1];
        expect(idsSecciones).toContain(hash);
      }

      if (rol === "USUARIO") {
        const destinos = nav.map((n) => n.href).join(" ");
        expect(destinos).not.toMatch(/\/(admin|socio|comite)/);
      }
    }
  });
});

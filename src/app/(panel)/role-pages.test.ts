import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

const mocks = vi.hoisted(() => ({
  requerirRolParaRuta: vi.fn(),
  requerirSesion: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  requerirRolParaRuta: mocks.requerirRolParaRuta,
  requerirSesion: mocks.requerirSesion,
}));

import UsuarioDashboardPage from "./usuario/page";
import SocioDashboardPage from "./socio/page";
import ComiteDashboardPage from "./comite/page";
import AdminDashboardPage from "./admin/page";

describe("páginas protegidas por rol", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("/usuario exige acceso a /usuario y renderiza el panel", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u1",
      socioId: "s1",
      nombreCompleto: "Ana Usuario",
      rol: "USUARIO",
      esComite: false,
    });
    const html = renderToString(await UsuarioDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/usuario");
    expect(html).toContain("Ana Usuario");
    expect(html).toContain("Mis Préstamos Activos");
  });

  it("/socio exige acceso a /socio y renderiza el panel", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u2",
      socioId: "s2",
      nombreCompleto: "Ana Socia",
      rol: "SOCIO",
      esComite: false,
    });
    const html = renderToString(await SocioDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/socio");
    expect(html).toContain("Historial de Aportes Mensuales");
  });

  it("/comite exige acceso a /comite y renderiza el panel", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u3",
      socioId: "s3",
      nombreCompleto: "Ana Comité",
      rol: "SOCIO",
      esComite: true,
    });
    const html = renderToString(await ComiteDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/comite");
    expect(html).toContain("Votos Pendientes de Préstamos");
  });

  it("/admin exige acceso a /admin y renderiza el panel", async () => {
    mocks.requerirRolParaRuta.mockResolvedValue({
      userId: "u4",
      socioId: "s4",
      nombreCompleto: "Ana Admin",
      rol: "ADMIN",
      esComite: false,
    });
    const html = renderToString(await AdminDashboardPage());
    expect(mocks.requerirRolParaRuta).toHaveBeenCalledWith("/admin");
    expect(html).toContain("Gestión de Socios y Novedades");
  });
});

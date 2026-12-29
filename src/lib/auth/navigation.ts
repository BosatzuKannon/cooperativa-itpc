import { puedeVerResumenCooperativa, puedeVotarPrestamo } from "@/lib/calculations";
import { ROLES_USUARIO, type RolUsuario } from "@/lib/types";

export interface SeccionPanel {
  id: string;
  titulo: string;
  etiquetaMenu: string;
  descripcion: string;
}

export interface ItemNavegacion {
  etiqueta: string;
  href: string;
}

export function esRolUsuario(valor: unknown): valor is RolUsuario {
  return (
    typeof valor === "string" &&
    (ROLES_USUARIO as readonly string[]).includes(valor)
  );
}

export function obtenerRutaInicioPorRol(
  rol: RolUsuario,
  esComite: boolean,
): string {
  switch (rol) {
    case "ADMIN":
      return "/admin";
    case "SOCIO":
      return esComite ? "/comite" : "/socio";
    case "USUARIO":
      return "/usuario";
  }
}

export function obtenerEtiquetaRol(
  rol: RolUsuario,
  esComite: boolean,
): string {
  switch (rol) {
    case "ADMIN":
      return "Administrador";
    case "SOCIO":
      return esComite ? "Socio del Comité" : "Socio";
    case "USUARIO":
      return "Usuario";
  }
}

export function esRutaPublica(pathname: string): boolean {
  return pathname === "/" || pathname === "";
}

function coincideConBase(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export function puedeAccederRuta(
  rol: RolUsuario,
  esComite: boolean,
  pathname: string,
): boolean {
  if (esRutaPublica(pathname)) {
    return true;
  }
  if (coincideConBase(pathname, "/admin")) {
    return rol === "ADMIN";
  }
  if (coincideConBase(pathname, "/comite")) {
    return puedeVotarPrestamo(rol, esComite);
  }
  if (coincideConBase(pathname, "/socio")) {
    return rol === "SOCIO" && !esComite;
  }
  if (coincideConBase(pathname, "/usuario")) {
    return rol === "USUARIO";
  }
  return false;
}

export function obtenerSeccionesPorRol(
  rol: RolUsuario,
  esComite: boolean,
): SeccionPanel[] {
  const secciones: SeccionPanel[] = [
    {
      id: "prestamos",
      titulo: "Mis Préstamos Activos",
      etiquetaMenu: "Mis Préstamos",
      descripcion:
        "Consulta tus préstamos vigentes, saldos de capital y el estado de tus solicitudes.",
    },
    {
      id: "solicitar-prestamo",
      titulo: "Solicitar Nuevo Préstamo",
      etiquetaMenu: "Solicitar Préstamo",
      descripcion:
        "Envía una solicitud de préstamo para que sea revisada y aprobada según las reglas de la cooperativa.",
    },
  ];

  if (puedeVerResumenCooperativa(rol)) {
    secciones.push(
      {
        id: "aportes",
        titulo: "Historial de Aportes Mensuales",
        etiquetaMenu: "Mis Aportes",
        descripcion:
          "Revisa el detalle de tus aportes mensuales acumulados desde tu ingreso a la cooperativa.",
      },
      {
        id: "resumen-cooperativa",
        titulo: "Estado General y Rendimientos de la Cooperativa",
        etiquetaMenu: "La Cooperativa",
        descripcion:
          "Indicadores de aportes acumulados, cartera activa, rendimientos, fondo de reserva y efectivo disponible (solo lectura).",
      },
    );
  }

  if (puedeVotarPrestamo(rol, esComite)) {
    secciones.push({
      id: "votos-pendientes",
      titulo: "Votos Pendientes de Préstamos",
      etiquetaMenu: "Votos Pendientes",
      descripcion:
        "Revisa las solicitudes pendientes de aprobación para votar a favor o en contra. Tus propias solicitudes no aparecen en esta lista.",
    });
  }

  if (rol === "ADMIN") {
    secciones.push(
      {
        id: "crear-prestamo",
        titulo: "Crear y Desembolsar Préstamos",
        etiquetaMenu: "Crear Préstamos",
        descripcion:
          "Busca o registra una persona por cédula y desembolsa préstamos con tasa de interés mensual editable (3% por defecto).",
      },
      {
        id: "abonos-pagos",
        titulo: "Registrar Abonos y Pagos",
        etiquetaMenu: "Abonos y Pagos",
        descripcion:
          "Registra pagos separando el abono a capital del pago de intereses para mantener saldos exactos.",
      },
      {
        id: "historico-solicitudes",
        titulo: "Histórico de Solicitudes y Excepciones",
        etiquetaMenu: "Histórico",
        descripcion:
          "Consulta el historial completo de solicitudes y gestiona excepciones de préstamos rechazados con justificación.",
      },
      {
        id: "aportes-mensuales",
        titulo: "Registro de Aportes Mensuales",
        etiquetaMenu: "Aportes del Mes",
        descripcion:
          "Registra en un clic las cuotas mensuales de aportes de los socios activos sin duplicar pagos.",
      },
      {
        id: "novedades-socios",
        titulo: "Gestión de Socios y Novedades",
        etiquetaMenu: "Socios",
        descripcion:
          "Administra ingresos de socios, asignación al comité y retiros con cruce de cuentas según sus aportes y deudas.",
      },
    );
  }

  return secciones;
}

export function obtenerNavegacionPorRol(
  rol: RolUsuario,
  esComite: boolean,
): ItemNavegacion[] {
  const base = obtenerRutaInicioPorRol(rol, esComite);
  const items: ItemNavegacion[] = [{ etiqueta: "Inicio", href: base }];

  for (const seccion of obtenerSeccionesPorRol(rol, esComite)) {
    items.push({
      etiqueta: seccion.etiquetaMenu,
      href: `${base}#${seccion.id}`,
    });
  }

  return items;
}

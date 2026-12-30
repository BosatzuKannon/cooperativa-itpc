import {
  obtenerEtiquetaRol,
  obtenerSeccionesPorRol,
  type SeccionPanel,
} from "@/lib/auth/navigation";
import type { SesionUsuario } from "@/lib/auth/session";
import { puedeVerResumenCooperativa, puedeVotarPrestamo } from "@/lib/calculations";
import type {
  ChecklistAportesDatos,
  MisAportesDatos,
  MovimientoReservaRegistro,
  ResumenCooperativa,
} from "@/lib/aportes/tipos";
import type {
  HistoricoPrestamoItem,
  PrestamoConDetalle,
  VotoPendienteItem,
} from "@/lib/prestamos/tipos";
import { ResumenCooperativaSection } from "@/components/aportes/resumen-cooperativa-section";
import { HistorialAportesSection } from "@/components/aportes/historial-aportes-section";
import { ChecklistAportesMensuales } from "@/components/aportes/checklist-aportes-mensuales";
import { FormularioAporteIndividual } from "@/components/aportes/formulario-aporte-individual";
import { FormularioMovimientoReserva } from "@/components/aportes/formulario-movimiento-reserva";
import { SeccionMisPrestamos } from "@/components/prestamos/seccion-mis-prestamos";
import { FormularioSolicitudPrestamo } from "@/components/prestamos/formulario-solicitud-prestamo";
import { SeccionVotosPendientes } from "@/components/prestamos/seccion-votos-pendientes";
import { SeccionHistoricoSolicitudes } from "@/components/prestamos/seccion-historico-solicitudes";
import { FormularioCrearDesembolsarPrestamo } from "@/components/prestamos/formulario-crear-desembolsar-prestamo";

interface PanelDashboardProps {
  sesion: SesionUsuario;
  resumen?: ResumenCooperativa | null;
  errorResumen?: string | null;
  misAportes?: MisAportesDatos | null;
  errorMisAportes?: string | null;
  checklistInicial?: ChecklistAportesDatos | null;
  errorChecklist?: string | null;
  movimientosReserva?: MovimientoReservaRegistro[];
  errorMovimientosReserva?: string | null;
  periodoInicial?: { anio: number; mes: number };
  fechaHoyInicial?: string;
  misPrestamos?: PrestamoConDetalle[];
  errorMisPrestamos?: string | null;
  votosPendientes?: VotoPendienteItem[];
  errorVotosPendientes?: string | null;
  historicoPrestamos?: HistoricoPrestamoItem[];
  errorHistoricoPrestamos?: string | null;
}

type BloqueSecciones =
  | { tipo: "modulo"; seccion: SeccionPanel }
  | { tipo: "tarjetas"; secciones: SeccionPanel[] };

function agruparSecciones(
  secciones: SeccionPanel[],
  esModulo: (id: string) => boolean,
): BloqueSecciones[] {
  const bloques: BloqueSecciones[] = [];
  let acumuladas: SeccionPanel[] = [];

  for (const seccion of secciones) {
    if (esModulo(seccion.id)) {
      if (acumuladas.length > 0) {
        bloques.push({ tipo: "tarjetas", secciones: acumuladas });
        acumuladas = [];
      }
      bloques.push({ tipo: "modulo", seccion });
    } else {
      acumuladas.push(seccion);
    }
  }

  if (acumuladas.length > 0) {
    bloques.push({ tipo: "tarjetas", secciones: acumuladas });
  }

  return bloques;
}

export function PanelDashboard({
  sesion,
  resumen = null,
  errorResumen = null,
  misAportes = null,
  errorMisAportes = null,
  checklistInicial = null,
  errorChecklist = null,
  movimientosReserva = [],
  errorMovimientosReserva = null,
  periodoInicial,
  fechaHoyInicial = "",
  misPrestamos = [],
  errorMisPrestamos = null,
  votosPendientes = [],
  errorVotosPendientes = null,
  historicoPrestamos = [],
  errorHistoricoPrestamos = null,
}: PanelDashboardProps) {
  const secciones = obtenerSeccionesPorRol(sesion.rol, sesion.esComite);
  const etiquetaRol = obtenerEtiquetaRol(sesion.rol, sesion.esComite);
  const puedeVerAportes = puedeVerResumenCooperativa(sesion.rol);
  const puedeVotar = puedeVotarPrestamo(sesion.rol, sesion.esComite);

  const periodo = periodoInicial ?? {
    anio: checklistInicial?.anio ?? 2026,
    mes: checklistInicial?.mes ?? 1,
  };

  const esModulo = (id: string): boolean => {
    if (id === "prestamos" || id === "solicitar-prestamo") return true;
    if (puedeVerAportes && (id === "aportes" || id === "resumen-cooperativa")) {
      return true;
    }
    if (puedeVotar && id === "votos-pendientes") return true;
    if (sesion.rol === "ADMIN" && (id === "crear-prestamo" || id === "historico-solicitudes" || id === "aportes-mensuales")) {
      return true;
    }
    return false;
  };

  const bloques = agruparSecciones(secciones, esModulo);
  const sociosOpciones = (checklistInicial?.socios ?? []).map((item) => ({
    socio_id: item.socio_id,
    nombre_completo: item.nombre_completo,
    identificacion: item.identificacion,
  }));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <section
        aria-labelledby="bienvenida-panel"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          {etiquetaRol}
        </span>
        <h1
          id="bienvenida-panel"
          className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl"
        >
          Hola, {sesion.nombreCompleto}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Bienvenido a tu panel de Fondo ITPC. Aquí encontrarás las herramientas y
          consultas disponibles según tu perfil en la cooperativa.
        </p>
      </section>

      {bloques.map((bloque, indice) =>
        bloque.tipo === "tarjetas" ? (
          <div
            key={`tarjetas-${bloque.secciones[0]?.id ?? indice}`}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
          >
            {bloque.secciones.map((seccion) => (
              <article
                key={seccion.id}
                id={seccion.id}
                className="scroll-mt-24 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-200"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold text-slate-900">
                      {seccion.titulo}
                    </h2>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      Vista inicial
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-600">
                    {seccion.descripcion}
                  </p>
                </div>
                <p className="mt-5 text-xs font-medium text-emerald-700">
                  Módulo habilitado para tu perfil · Detalle interactivo próximamente
                </p>
              </article>
            ))}
          </div>
        ) : (
          <section
            key={bloque.seccion.id}
            id={bloque.seccion.id}
            aria-labelledby={`titulo-${bloque.seccion.id}`}
            className="scroll-mt-24 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
          >
            <div className="space-y-1 border-b border-slate-100 pb-4">
              <h2
                id={`titulo-${bloque.seccion.id}`}
                className="text-lg font-bold text-slate-900 sm:text-xl"
              >
                {bloque.seccion.titulo}
              </h2>
              <p className="text-sm text-slate-600">
                {bloque.seccion.descripcion}
              </p>
            </div>

            {bloque.seccion.id === "resumen-cooperativa" && puedeVerAportes ? (
              <ResumenCooperativaSection
                resumen={resumen}
                errorResumen={errorResumen}
              />
            ) : null}

            {bloque.seccion.id === "aportes" && puedeVerAportes ? (
              <HistorialAportesSection
                misAportes={misAportes}
                errorMisAportes={errorMisAportes}
              />
            ) : null}

            {bloque.seccion.id === "prestamos" ? (
              <SeccionMisPrestamos
                prestamos={misPrestamos}
                error={errorMisPrestamos}
                esAdmin={sesion.rol === "ADMIN"}
                fechaHoyInicial={fechaHoyInicial}
                periodoInicial={`${periodo.anio}-${String(periodo.mes).padStart(2, "0")}`}
              />
            ) : null}

            {bloque.seccion.id === "solicitar-prestamo" ? (
              <FormularioSolicitudPrestamo nombreSolicitante={sesion.nombreCompleto} />
            ) : null}

            {bloque.seccion.id === "votos-pendientes" && puedeVotar ? (
              <SeccionVotosPendientes prestamos={votosPendientes} error={errorVotosPendientes} />
            ) : null}

            {bloque.seccion.id === "crear-prestamo" && sesion.rol === "ADMIN" ? (
              <FormularioCrearDesembolsarPrestamo fechaHoyInicial={fechaHoyInicial} />
            ) : null}

            {bloque.seccion.id === "historico-solicitudes" && sesion.rol === "ADMIN" ? (
              <SeccionHistoricoSolicitudes
                prestamos={historicoPrestamos}
                error={errorHistoricoPrestamos}
                fechaHoyInicial={fechaHoyInicial}
              />
            ) : null}

            {bloque.seccion.id === "aportes-mensuales" &&
            sesion.rol === "ADMIN" ? (
              <div className="space-y-6">
                <ChecklistAportesMensuales
                  inicial={checklistInicial}
                  errorInicial={errorChecklist}
                  periodoPorDefecto={periodo}
                />
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                  <FormularioAporteIndividual
                    socios={sociosOpciones}
                    periodoInicial={periodo}
                  />
                  <FormularioMovimientoReserva
                    saldoInicial={resumen?.fondo_reserva ?? null}
                    movimientosIniciales={movimientosReserva}
                    socios={sociosOpciones}
                    periodoInicial={periodo}
                    errorMovimientos={errorMovimientosReserva}
                  />
                </div>
              </div>
            ) : null}
          </section>
        ),
      )}
    </div>
  );
}

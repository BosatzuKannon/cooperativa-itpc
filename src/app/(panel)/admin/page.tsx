import {
  getChecklistAportesMensualesAction,
  getMisAportesAction,
  getMovimientosFondoReservaAction,
  getResumenCooperativaAction,
} from "@/app/actions/aportes";
import {
  getHistoricoSolicitudesAction,
  getMisPrestamosAction,
  getVotosPendientesAction,
} from "@/app/actions/prestamos";
import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { obtenerPeriodoActualColombia } from "@/lib/aportes/formato";
import { obtenerFechaHoyColombia } from "@/lib/prestamos/formato";
import { requerirRolParaRuta } from "@/lib/auth/session";
import { puedeVotarPrestamo } from "@/lib/calculations";

export const instant = false;

export default async function AdminDashboardPage() {
  const sesion = await requerirRolParaRuta("/admin");
  const periodo = obtenerPeriodoActualColombia();

  const [resumenRes, misAportesRes, checklistRes, movimientosRes, misPrestamosRes, historicoRes, votosRes] =
    await Promise.all([
      getResumenCooperativaAction(),
      getMisAportesAction(),
      getChecklistAportesMensualesAction(periodo.anio, periodo.mes),
      getMovimientosFondoReservaAction(10),
      getMisPrestamosAction(),
      getHistoricoSolicitudesAction(),
      puedeVotarPrestamo(sesion.rol, sesion.esComite)
        ? getVotosPendientesAction()
        : Promise.resolve(null),
    ]);

  return (
    <PanelDashboard
      sesion={sesion}
      resumen={resumenRes.ok ? resumenRes.data : null}
      errorResumen={resumenRes.ok ? null : resumenRes.error}
      misAportes={misAportesRes.ok ? misAportesRes.data : null}
      errorMisAportes={misAportesRes.ok ? null : misAportesRes.error}
      checklistInicial={checklistRes.ok ? checklistRes.data : null}
      errorChecklist={checklistRes.ok ? null : checklistRes.error}
      movimientosReserva={
        movimientosRes.ok ? movimientosRes.data.movimientos : []
      }
      errorMovimientosReserva={movimientosRes.ok ? null : movimientosRes.error}
      misPrestamos={misPrestamosRes.ok ? misPrestamosRes.data.prestamos : []}
      errorMisPrestamos={misPrestamosRes.ok ? null : misPrestamosRes.error}
      historicoPrestamos={historicoRes.ok ? historicoRes.data.prestamos : []}
      errorHistoricoPrestamos={historicoRes.ok ? null : historicoRes.error}
      votosPendientes={votosRes?.ok ? votosRes.data.prestamos : []}
      errorVotosPendientes={votosRes && !votosRes.ok ? votosRes.error : null}
      periodoInicial={periodo}
      fechaHoyInicial={obtenerFechaHoyColombia()}
    />
  );
}

import {
  getChecklistAportesMensualesAction,
  getMisAportesAction,
  getMovimientosFondoReservaAction,
  getResumenCooperativaAction,
} from "@/app/actions/aportes";
import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { obtenerPeriodoActualColombia } from "@/lib/aportes/formato";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function AdminDashboardPage() {
  const sesion = await requerirRolParaRuta("/admin");
  const periodo = obtenerPeriodoActualColombia();

  const [resumenRes, misAportesRes, checklistRes, movimientosRes] =
    await Promise.all([
      getResumenCooperativaAction(),
      getMisAportesAction(),
      getChecklistAportesMensualesAction(periodo.anio, periodo.mes),
      getMovimientosFondoReservaAction(10),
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
      periodoInicial={periodo}
    />
  );
}

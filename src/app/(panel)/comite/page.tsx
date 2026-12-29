import {
  getMisAportesAction,
  getResumenCooperativaAction,
} from "@/app/actions/aportes";
import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { obtenerPeriodoActualColombia } from "@/lib/aportes/formato";
import { requerirRolParaRuta } from "@/lib/auth/session";
import { puedeVerResumenCooperativa } from "@/lib/calculations";

export const instant = false;

export default async function ComiteDashboardPage() {
  const sesion = await requerirRolParaRuta("/comite");
  const periodo = obtenerPeriodoActualColombia();

  if (!puedeVerResumenCooperativa(sesion.rol)) {
    return <PanelDashboard sesion={sesion} periodoInicial={periodo} />;
  }

  const [resumenRes, misAportesRes] = await Promise.all([
    getResumenCooperativaAction(),
    getMisAportesAction(),
  ]);

  return (
    <PanelDashboard
      sesion={sesion}
      resumen={resumenRes.ok ? resumenRes.data : null}
      errorResumen={resumenRes.ok ? null : resumenRes.error}
      misAportes={misAportesRes.ok ? misAportesRes.data : null}
      errorMisAportes={misAportesRes.ok ? null : misAportesRes.error}
      periodoInicial={periodo}
    />
  );
}

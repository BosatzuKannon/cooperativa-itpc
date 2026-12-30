import {
  getMisAportesAction,
  getResumenCooperativaAction,
} from "@/app/actions/aportes";
import { getMisPrestamosAction } from "@/app/actions/prestamos";
import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { obtenerPeriodoActualColombia } from "@/lib/aportes/formato";
import { obtenerFechaHoyColombia } from "@/lib/prestamos/formato";
import { requerirRolParaRuta } from "@/lib/auth/session";
import { puedeVerResumenCooperativa } from "@/lib/calculations";

export const instant = false;

export default async function SocioDashboardPage() {
  const sesion = await requerirRolParaRuta("/socio");
  const periodo = obtenerPeriodoActualColombia();

  const [resumenRes, misAportesRes, misPrestamosRes] = await Promise.all([
    puedeVerResumenCooperativa(sesion.rol)
      ? getResumenCooperativaAction()
      : Promise.resolve(null),
    puedeVerResumenCooperativa(sesion.rol)
      ? getMisAportesAction()
      : Promise.resolve(null),
    getMisPrestamosAction(),
  ]);

  return (
    <PanelDashboard
      sesion={sesion}
      resumen={resumenRes?.ok ? resumenRes.data : null}
      errorResumen={resumenRes && !resumenRes.ok ? resumenRes.error : null}
      misAportes={misAportesRes?.ok ? misAportesRes.data : null}
      errorMisAportes={misAportesRes && !misAportesRes.ok ? misAportesRes.error : null}
      misPrestamos={misPrestamosRes.ok ? misPrestamosRes.data.prestamos : []}
      errorMisPrestamos={misPrestamosRes.ok ? null : misPrestamosRes.error}
      periodoInicial={periodo}
      fechaHoyInicial={obtenerFechaHoyColombia()}
    />
  );
}

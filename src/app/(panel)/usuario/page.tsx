import { getMisPrestamosAction } from "@/app/actions/prestamos";
import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { obtenerPeriodoActualColombia } from "@/lib/aportes/formato";
import { obtenerFechaHoyColombia } from "@/lib/prestamos/formato";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function UsuarioDashboardPage() {
  const sesion = await requerirRolParaRuta("/usuario");
  const periodo = obtenerPeriodoActualColombia();
  const misPrestamosRes = await getMisPrestamosAction();

  return (
    <PanelDashboard
      sesion={sesion}
      periodoInicial={periodo}
      fechaHoyInicial={obtenerFechaHoyColombia()}
      misPrestamos={misPrestamosRes.ok ? misPrestamosRes.data.prestamos : []}
      errorMisPrestamos={misPrestamosRes.ok ? null : misPrestamosRes.error}
    />
  );
}

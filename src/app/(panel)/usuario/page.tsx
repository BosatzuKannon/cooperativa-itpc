import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function UsuarioDashboardPage() {
  const sesion = await requerirRolParaRuta("/usuario");
  return <PanelDashboard sesion={sesion} />;
}

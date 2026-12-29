import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function ComiteDashboardPage() {
  const sesion = await requerirRolParaRuta("/comite");
  return <PanelDashboard sesion={sesion} />;
}

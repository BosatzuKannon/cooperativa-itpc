import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function SocioDashboardPage() {
  const sesion = await requerirRolParaRuta("/socio");
  return <PanelDashboard sesion={sesion} />;
}

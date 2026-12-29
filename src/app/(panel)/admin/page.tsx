import { PanelDashboard } from "@/components/layout/panel-dashboard";
import { requerirRolParaRuta } from "@/lib/auth/session";

export const instant = false;

export default async function AdminDashboardPage() {
  const sesion = await requerirRolParaRuta("/admin");
  return <PanelDashboard sesion={sesion} />;
}

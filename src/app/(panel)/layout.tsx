import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { requerirSesion } from "@/lib/auth/session";

export const instant = false;

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const sesion = await requerirSesion();

  return (
    <AppShell
      nombreCompleto={sesion.nombreCompleto}
      rol={sesion.rol}
      esComite={sesion.esComite}
    >
      {children}
    </AppShell>
  );
}

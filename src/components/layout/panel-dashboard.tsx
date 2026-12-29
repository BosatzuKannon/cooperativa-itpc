import {
  obtenerEtiquetaRol,
  obtenerSeccionesPorRol,
} from "@/lib/auth/navigation";
import type { SesionUsuario } from "@/lib/auth/session";

interface PanelDashboardProps {
  sesion: SesionUsuario;
}

export function PanelDashboard({ sesion }: PanelDashboardProps) {
  const secciones = obtenerSeccionesPorRol(sesion.rol, sesion.esComite);
  const etiquetaRol = obtenerEtiquetaRol(sesion.rol, sesion.esComite);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <section
        aria-labelledby="bienvenida-panel"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
          {etiquetaRol}
        </span>
        <h1 id="bienvenida-panel" className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">
          Hola, {sesion.nombreCompleto}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600 sm:text-base">
          Bienvenido a tu panel de Fondo ITPC. Aquí encontrarás las herramientas y
          consultas disponibles según tu perfil en la cooperativa.
        </p>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {secciones.map((seccion) => (
          <article
            key={seccion.id}
            id={seccion.id}
            className="scroll-mt-24 flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-emerald-200"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">
                  {seccion.titulo}
                </h2>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                  Vista inicial
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600">
                {seccion.descripcion}
              </p>
            </div>
            <p className="mt-5 text-xs font-medium text-emerald-700">
              Módulo habilitado para tu perfil · Detalle interactivo próximamente
            </p>
          </article>
        ))}
      </div>
    </div>
  );
}

import {
  etiquetaTipoAporte,
  formatearCOP,
  formatearFechaISO,
  obtenerNombreMes,
} from "@/lib/aportes/formato";
import type { MisAportesDatos } from "@/lib/aportes/tipos";
import type { TipoAporte } from "@/lib/types";

interface HistorialAportesSectionProps {
  misAportes: MisAportesDatos | null;
  errorMisAportes?: string | null;
}

function clasesBadgeTipo(tipo: TipoAporte): string {
  switch (tipo) {
    case "MENSUAL":
      return "bg-emerald-100 text-emerald-800";
    case "IGUALACION":
      return "bg-sky-100 text-sky-800";
    case "LIQUIDACION":
      return "bg-amber-100 text-amber-800";
  }
}

export function HistorialAportesSection({
  misAportes,
  errorMisAportes,
}: HistorialAportesSectionProps) {
  return (
    <div className="space-y-4">
      {errorMisAportes ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {errorMisAportes}
        </div>
      ) : null}

      {misAportes ? (
        <>
          <div className="flex flex-col gap-1 rounded-xl bg-emerald-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-semibold text-emerald-900">
              Total acumulado de aportes
            </span>
            <span className="text-xl font-bold text-emerald-800 sm:text-2xl">
              {formatearCOP(misAportes.total_aportes)}
            </span>
          </div>

          {misAportes.aportes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
              Aún no tienes aportes registrados en la cooperativa.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-[640px] w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3">
                      Período
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Tipo
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Fecha de pago
                    </th>
                    <th scope="col" className="px-4 py-3 text-right">
                      Monto
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Observaciones
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {misAportes.aportes.map((aporte) => (
                    <tr key={aporte.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                        {`${obtenerNombreMes(aporte.mes)} ${aporte.anio}`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${clasesBadgeTipo(aporte.tipo)}`}
                        >
                          {etiquetaTipoAporte(aporte.tipo)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {formatearFechaISO(aporte.fecha_pago)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                        {formatearCOP(aporte.monto)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {aporte.observaciones ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { castCommitteeVoteAction } from "@/app/actions/prestamos";
import { formatearCOP, formatearFechaISO } from "@/lib/aportes/formato";
import { ejecutarVotoComite } from "@/lib/prestamos/flujos-prestamos";
import type { VotoPendienteItem } from "@/lib/prestamos/tipos";

interface SeccionVotosPendientesProps {
  prestamos: VotoPendienteItem[];
  error?: string | null;
}

export function SeccionVotosPendientes({
  prestamos,
  error = null,
}: SeccionVotosPendientesProps) {
  const router = useRouter();
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function votar(prestamo: VotoPendienteItem, voto: "APROBADO" | "RECHAZADO") {
    setMensaje(null);
    setErrorAccion(null);
    startTransition(async () => {
      const resultado = await ejecutarVotoComite({
        prestamoId: prestamo.id,
        voto,
        comentario: comentarios[prestamo.id] ?? null,
        nombreSolicitante: prestamo.nombre_solicitante,
        monto: prestamo.monto_solicitado,
        confirmar: (texto) => window.confirm(texto),
        votar: castCommitteeVoteAction,
      });
      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        router.refresh();
      } else if (resultado.tipo === "error") {
        setErrorAccion(resultado.error);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-slate-900">Solicitudes pendientes de voto</h3>
        <p className="text-sm text-slate-600">Solo aparecen solicitudes donde aún no has votado y no eres el solicitante.</p>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</div> : null}
      {errorAccion ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{errorAccion}</div> : null}
      {mensaje ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{mensaje}</div> : null}

      {prestamos.length === 0 ? (
        <p className="text-sm text-slate-600">No hay solicitudes pendientes de tu voto en este momento.</p>
      ) : (
        <div className="space-y-3">
          {prestamos.map((prestamo) => (
            <article key={prestamo.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">{prestamo.nombre_solicitante}</p>
                  <p className="text-sm font-semibold text-emerald-800">{formatearCOP(prestamo.monto_solicitado)}</p>
                </div>
                <p className="text-sm text-slate-600">{prestamo.motivo_solicitud ?? "Sin motivo registrado."}</p>
                <p className="text-xs text-slate-500">Solicitado: {formatearFechaISO(prestamo.fecha_solicitud)} · Votos emitidos: {prestamo.progreso_votos.emitidos}/{prestamo.progreso_votos.total_elegibles}</p>
                <label htmlFor={`comentario-${prestamo.id}`} className="text-xs font-medium text-slate-700">Comentario (opcional)</label>
                <textarea
                  id={`comentario-${prestamo.id}`}
                  rows={2}
                  maxLength={500}
                  value={comentarios[prestamo.id] ?? ""}
                  onChange={(e) => setComentarios((prev) => ({ ...prev, [prestamo.id]: e.target.value }))}
                  disabled={isPending}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
                />
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={isPending} onClick={() => votar(prestamo, "APROBADO")} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                    Aprobar
                  </button>
                  <button type="button" disabled={isPending} onClick={() => votar(prestamo, "RECHAZADO")} className="rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">
                    Rechazar
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

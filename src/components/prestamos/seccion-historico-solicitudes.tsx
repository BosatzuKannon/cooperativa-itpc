"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  disburseLoanAction,
  overrideRejectedLoanAction,
} from "@/app/actions/prestamos";
import { formatearCOP, formatearFechaISO } from "@/lib/aportes/formato";
import { ESTADOS_PRESTAMO } from "@/lib/types";
import { clasesBadgeEstadoPrestamo, etiquetaEstadoPrestamo, formatearTasaInteres } from "@/lib/prestamos/formato";
import type { HistoricoPrestamoItem } from "@/lib/prestamos/tipos";
import { ejecutarDesembolsoPrestamo, ejecutarOverridePrestamo, filtrarPrestamosPorEstado } from "@/lib/prestamos/flujos-prestamos";

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

interface SeccionHistoricoSolicitudesProps {
  prestamos: HistoricoPrestamoItem[];
  error?: string | null;
  fechaHoyInicial: string;
}

export function SeccionHistoricoSolicitudes({
  prestamos,
  error = null,
  fechaHoyInicial,
}: SeccionHistoricoSolicitudesProps) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<"TODOS" | (typeof ESTADOS_PRESTAMO)[number]>("TODOS");
  const [tasas, setTasas] = useState<Record<string, string>>({});
  const [fechas, setFechas] = useState<Record<string, string>>({});
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtrados = useMemo(() => filtrarPrestamosPorEstado(prestamos, filtro), [prestamos, filtro]);

  function desembolsar(prestamo: HistoricoPrestamoItem) {
    setMensaje(null);
    setErrorAccion(null);
    startTransition(async () => {
      const resultado = await ejecutarDesembolsoPrestamo({
        prestamoId: prestamo.id,
        tasaInteresMensual: tasas[prestamo.id] ?? "3",
        fechaDesembolso: fechas[prestamo.id] ?? fechaHoyInicial,
        nombreSolicitante: prestamo.nombre_solicitante,
        monto: prestamo.monto_solicitado,
        confirmar: (texto) => window.confirm(texto),
        desembolsar: disburseLoanAction,
      });
      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        router.refresh();
      } else if (resultado.tipo === "error") {
        setErrorAccion(resultado.error);
      }
    });
  }

  function autorizarExcepcion(prestamo: HistoricoPrestamoItem) {
    setMensaje(null);
    setErrorAccion(null);
    startTransition(async () => {
      const resultado = await ejecutarOverridePrestamo({
        prestamoId: prestamo.id,
        motivoExcepcion: motivos[prestamo.id] ?? "",
        nombreSolicitante: prestamo.nombre_solicitante,
        monto: prestamo.monto_solicitado,
        confirmar: (texto) => window.confirm(texto),
        override: overrideRejectedLoanAction,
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">Histórico de solicitudes</h3>
          <p className="text-sm text-slate-600">Filtra solicitudes, desembolsa aprobadas y autoriza excepciones justificadas.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="filtro-estado-prestamo" className="text-sm font-medium text-slate-800">Estado</label>
          <select id="filtro-estado-prestamo" value={filtro} onChange={(e) => setFiltro(e.target.value as typeof filtro)} className={CLASE_CAMPO}>
            <option value="TODOS">Todos los estados</option>
            {ESTADOS_PRESTAMO.map((estado) => (
              <option key={estado} value={estado}>{etiquetaEstadoPrestamo(estado)}</option>
            ))}
          </select>
        </div>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</div> : null}
      {errorAccion ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{errorAccion}</div> : null}
      {mensaje ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{mensaje}</div> : null}

      {filtrados.length === 0 ? (
        <p className="text-sm text-slate-600">No hay solicitudes para el filtro seleccionado.</p>
      ) : (
        <div className="space-y-3">
          {filtrados.map((prestamo) => (
            <article key={prestamo.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{prestamo.nombre_solicitante}</p>
                    <p className="text-xs text-slate-500">Cédula: {prestamo.identificacion}{prestamo.telefono ? ` · Tel: ${prestamo.telefono}` : ""}</p>
                  </div>
                  <span className={clasesBadgeEstadoPrestamo(prestamo.estado)}>{etiquetaEstadoPrestamo(prestamo.estado)}</span>
                </div>
                <p className="text-sm text-slate-700">{formatearCOP(prestamo.monto_solicitado)} · Saldo: {formatearCOP(prestamo.saldo_capital)} · Tasa: {formatearTasaInteres(prestamo.tasa_interes_mensual)}</p>
                <p className="text-xs text-slate-500">Solicitud: {formatearFechaISO(prestamo.fecha_solicitud)}{prestamo.fecha_desembolso ? ` · Desembolso: ${formatearFechaISO(prestamo.fecha_desembolso)}` : ""}</p>
                <p className="text-xs text-slate-500">Votos: {prestamo.progreso_votos.aprobados}/{prestamo.progreso_votos.total_elegibles} aprobados · {prestamo.progreso_votos.rechazados} rechazados</p>
                {prestamo.motivo_solicitud ? <p className="text-sm text-slate-600">Motivo: {prestamo.motivo_solicitud}</p> : null}
                {prestamo.motivo_excepcion ? <p className="text-sm text-amber-800">Excepción: {prestamo.motivo_excepcion}</p> : null}

                {prestamo.estado === "APROBADO" ? (
                  <div className="mt-2 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`tasa-${prestamo.id}`} className="text-xs font-medium text-slate-700">Tasa mensual (%)</label>
                      <input id={`tasa-${prestamo.id}`} type="text" inputMode="decimal" value={tasas[prestamo.id] ?? "3"} onChange={(e) => setTasas((p) => ({ ...p, [prestamo.id]: e.target.value }))} className={CLASE_CAMPO} disabled={isPending} />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor={`fecha-desembolso-${prestamo.id}`} className="text-xs font-medium text-slate-700">Fecha de desembolso</label>
                      <input id={`fecha-desembolso-${prestamo.id}`} type="date" value={fechas[prestamo.id] ?? fechaHoyInicial} onChange={(e) => setFechas((p) => ({ ...p, [prestamo.id]: e.target.value }))} className={CLASE_CAMPO} disabled={isPending} />
                    </div>
                    <div className="flex items-end">
                      <button type="button" disabled={isPending} onClick={() => desembolsar(prestamo)} className="w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
                        Desembolsar
                      </button>
                    </div>
                  </div>
                ) : null}

                {prestamo.estado === "RECHAZADO" ? (
                  <div className="mt-2 space-y-2 rounded-xl bg-amber-50 p-3">
                    <label htmlFor={`motivo-excepcion-${prestamo.id}`} className="text-xs font-medium text-slate-700">Motivo de excepción (opcional)</label>
                    <textarea id={`motivo-excepcion-${prestamo.id}`} rows={2} maxLength={1000} value={motivos[prestamo.id] ?? ""} onChange={(e) => setMotivos((p) => ({ ...p, [prestamo.id]: e.target.value }))} className={CLASE_CAMPO} disabled={isPending} />
                    <button type="button" disabled={isPending} onClick={() => autorizarExcepcion(prestamo)} className="rounded-xl border border-amber-400 bg-white px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60">
                      Autorizar excepción
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

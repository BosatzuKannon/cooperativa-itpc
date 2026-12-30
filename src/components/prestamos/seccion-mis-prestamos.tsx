"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { registerLoanPaymentAction, marcarPrestamoEnMoraAction } from "@/app/actions/prestamos";
import { formatearCOP, formatearFechaISO } from "@/lib/aportes/formato";
import { calcularInteresMensual } from "@/lib/calculations";
import { clasesBadgeEstadoPrestamo, etiquetaEstadoPrestamo, formatearTasaInteres } from "@/lib/prestamos/formato";
import type { PrestamoConDetalle } from "@/lib/prestamos/tipos";
import { ejecutarMarcarEnMora, ejecutarRegistroPagoPrestamo } from "@/lib/prestamos/flujos-prestamos";

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

interface SeccionMisPrestamosProps {
  prestamos: PrestamoConDetalle[];
  error?: string | null;
  esAdmin: boolean;
  fechaHoyInicial: string;
  periodoInicial: string;
}

export function SeccionMisPrestamos({
  prestamos,
  error = null,
  esAdmin,
  fechaHoyInicial,
  periodoInicial,
}: SeccionMisPrestamosProps) {
  const router = useRouter();
  const [prestamoSeleccionado, setPrestamoSeleccionado] = useState<string>("");
  const [abonoCapital, setAbonoCapital] = useState("");
  const [pagoIntereses, setPagoIntereses] = useState("");
  const [fechaPago, setFechaPago] = useState(fechaHoyInicial);
  const [periodoInteres, setPeriodoInteres] = useState(periodoInicial);
  const [observaciones, setObservaciones] = useState("");
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const seleccionado = prestamos.find((p) => p.id === prestamoSeleccionado) ?? null;
  const sugerido = seleccionado ? calcularInteresMensual(seleccionado.saldo_capital, seleccionado.tasa_interes_mensual) : 0;

  function registrarPago() {
    if (!seleccionado) {
      setErrorAccion("Selecciona un préstamo para registrar el pago.");
      return;
    }
    setMensaje(null);
    setErrorAccion(null);
    startTransition(async () => {
      const resultado = await ejecutarRegistroPagoPrestamo({
        payload: {
          prestamo_id: seleccionado.id,
          abono_capital: abonoCapital === "" ? 0 : Number(abonoCapital),
          pago_intereses: pagoIntereses === "" ? 0 : Number(pagoIntereses),
          fecha_pago: fechaPago || undefined,
          periodo_interes: periodoInteres || undefined,
          observaciones,
        },
        nombreSolicitante: "el préstamo seleccionado",
        confirmar: (texto) => window.confirm(texto),
        registrar: registerLoanPaymentAction,
      });
      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        setAbonoCapital("");
        setPagoIntereses("");
        setObservaciones("");
        router.refresh();
      } else if (resultado.tipo === "error") {
        setErrorAccion(resultado.error);
      }
    });
  }

  function marcarMora(id: string) {
    setMensaje(null);
    setErrorAccion(null);
    startTransition(async () => {
      const resultado = await ejecutarMarcarEnMora({
        prestamoId: id,
        nombreSolicitante: "este socio",
        confirmar: (texto) => window.confirm(texto),
        marcar: marcarPrestamoEnMoraAction,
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
        <h3 className="text-base font-bold text-slate-900">Mis préstamos</h3>
        <p className="text-sm text-slate-600">Consulta el estado, saldo y pagos registrados de tus préstamos.</p>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</div> : null}
      {errorAccion ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{errorAccion}</div> : null}
      {mensaje ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{mensaje}</div> : null}

      {prestamos.length === 0 ? (
        <p className="text-sm text-slate-600">No tienes préstamos registrados por ahora.</p>
      ) : (
        <div className="space-y-3">
          {prestamos.map((prestamo) => (
            <article key={prestamo.id} className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900">{formatearCOP(prestamo.monto_solicitado)}</p>
                    <span className={clasesBadgeEstadoPrestamo(prestamo.estado)}>{etiquetaEstadoPrestamo(prestamo.estado)}</span>
                  </div>
                  <p className="text-sm text-slate-600">Saldo capital: {formatearCOP(prestamo.saldo_capital)} · Tasa: {formatearTasaInteres(prestamo.tasa_interes_mensual)}</p>
                  <p className="text-xs text-slate-500">Solicitud: {formatearFechaISO(prestamo.fecha_solicitud)}{prestamo.fecha_desembolso ? ` · Desembolso: ${formatearFechaISO(prestamo.fecha_desembolso)}` : ""}</p>
                  <p className="text-xs text-slate-500">Votos: {prestamo.progreso_votos.aprobados}/{prestamo.progreso_votos.total_elegibles} aprobados · {prestamo.progreso_votos.rechazados} rechazados</p>
                </div>
                {esAdmin && prestamo.estado === "ACTIVO" ? (
                  <button type="button" disabled={isPending} onClick={() => marcarMora(prestamo.id)} className="rounded-lg border border-orange-300 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-50 disabled:opacity-60">
                    Marcar en mora
                  </button>
                ) : null}
              </div>
              {prestamo.pagos.length > 0 ? (
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-[520px] w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Fecha</th>
                        <th className="px-3 py-2">Periodo</th>
                        <th className="px-3 py-2 text-right">Abono capital</th>
                        <th className="px-3 py-2 text-right">Intereses</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {prestamo.pagos.map((pago) => (
                        <tr key={pago.id}>
                          <td className="px-3 py-2 text-slate-700">{formatearFechaISO(pago.fecha_pago)}</td>
                          <td className="px-3 py-2 text-slate-700">{pago.periodo_interes ?? "-"}</td>
                          <td className="px-3 py-2 text-right text-slate-900">{formatearCOP(pago.abono_capital)}</td>
                          <td className="px-3 py-2 text-right text-slate-900">{formatearCOP(pago.pago_intereses)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {esAdmin ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h4 className="text-sm font-bold text-slate-900">Registrar abono o pago</h4>
          <p className="mt-1 text-xs text-slate-600">Selecciona un préstamo activo o en mora para registrar capital e intereses por separado.</p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="pago-prestamo" className="text-sm font-medium text-slate-800">Préstamo</label>
              <select id="pago-prestamo" value={prestamoSeleccionado} onChange={(e) => setPrestamoSeleccionado(e.target.value)} className={CLASE_CAMPO} disabled={isPending}>
                <option value="">Selecciona un préstamo</option>
                {prestamos.filter((p) => p.estado === "ACTIVO" || p.estado === "EN_MORA").map((p) => (
                  <option key={p.id} value={p.id}>{`${formatearCOP(p.monto_solicitado)} · saldo ${formatearCOP(p.saldo_capital)} · ${etiquetaEstadoPrestamo(p.estado)}`}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pago-capital" className="text-sm font-medium text-slate-800">Abono a capital</label>
              <input id="pago-capital" type="text" inputMode="numeric" value={abonoCapital} onChange={(e) => setAbonoCapital(e.target.value.replace(/\D/g, ""))} className={CLASE_CAMPO} disabled={isPending} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pago-interes" className="text-sm font-medium text-slate-800">Pago de intereses</label>
              <input id="pago-interes" type="text" inputMode="numeric" value={pagoIntereses} onChange={(e) => setPagoIntereses(e.target.value.replace(/\D/g, ""))} placeholder={sugerido > 0 ? `Sugerido: ${sugerido}` : "0"} className={CLASE_CAMPO} disabled={isPending} />
              {seleccionado ? <p className="text-xs text-slate-500">Interés mensual sugerido: {formatearCOP(sugerido)}</p> : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pago-fecha" className="text-sm font-medium text-slate-800">Fecha de pago</label>
              <input id="pago-fecha" type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="pago-periodo" className="text-sm font-medium text-slate-800">Periodo de interés</label>
              <input id="pago-periodo" type="month" value={periodoInteres} onChange={(e) => setPeriodoInteres(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="pago-observaciones" className="text-sm font-medium text-slate-800">Observaciones</label>
              <textarea id="pago-observaciones" rows={2} maxLength={500} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
            </div>
          </div>
          <button type="button" onClick={registrarPago} disabled={isPending} className="mt-4 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
            {isPending ? "Registrando pago..." : "Registrar pago"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

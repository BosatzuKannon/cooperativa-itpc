"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PiggyBank } from "lucide-react";

import { registrarMovimientoFondoReservaAction } from "@/app/actions/aportes";
import {
  etiquetaTipoMovimientoReserva,
  formatearCOP,
  formatearFechaISO,
} from "@/lib/aportes/formato";
import { ejecutarRegistroMovimientoReserva } from "@/lib/aportes/flujos-admin";
import type { MovimientoReservaRegistro } from "@/lib/aportes/tipos";
import { TIPOS_MOVIMIENTO_RESERVA, type TipoMovimientoReserva } from "@/lib/types";

interface FormularioMovimientoReservaProps {
  saldoInicial: number | null;
  movimientosIniciales: ReadonlyArray<MovimientoReservaRegistro>;
  socios: ReadonlyArray<{
    socio_id: string;
    nombre_completo: string;
    identificacion: string;
  }>;
  periodoInicial?: { anio: number; mes: number };
  errorMovimientos?: string | null;
}

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

export function FormularioMovimientoReserva({
  saldoInicial,
  movimientosIniciales,
  socios,
  periodoInicial,
  errorMovimientos,
}: FormularioMovimientoReservaProps) {
  const router = useRouter();
  const [tipoMovimiento, setTipoMovimiento] =
    useState<TipoMovimientoReserva>("APORTE");
  const [monto, setMonto] = useState("");
  const [anio, setAnio] = useState(String(periodoInicial?.anio ?? 2026));
  const [socioId, setSocioId] = useState("");
  const [fecha, setFecha] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState<string | null>(errorMovimientos ?? null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [saldoEstimadoLocal, setSaldoEstimadoLocal] = useState<number | null>(
    null,
  );
  const [ultimoSaldoProp, setUltimoSaldoProp] = useState(saldoInicial);
  const [isPending, startTransition] = useTransition();

  if (ultimoSaldoProp !== saldoInicial) {
    setUltimoSaldoProp(saldoInicial);
    setSaldoEstimadoLocal(null);
  }

  const saldoMostrado = saldoEstimadoLocal ?? saldoInicial;

  function enviarMovimiento(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await ejecutarRegistroMovimientoReserva({
        payload: {
          tipo_movimiento: tipoMovimiento,
          monto,
          anio,
          socio_id: socioId === "" ? null : socioId,
          fecha: fecha.trim() === "" ? undefined : fecha,
          observaciones,
        },
        confirmar: (texto) => window.confirm(texto),
        registrar: registrarMovimientoFondoReservaAction,
      });

      if (resultado.tipo === "registrado") {
        setSaldoEstimadoLocal(resultado.datos.saldo_resultante);
        setMensaje(resultado.mensaje);
        setMonto("");
        setObservaciones("");
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <PiggyBank className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold text-emerald-800 sm:text-sm">
              Saldo actual del fondo de reserva
            </p>
            <p className="text-xl font-bold text-emerald-950 sm:text-2xl">
              {saldoMostrado !== null ? formatearCOP(saldoMostrado) : "—"}
            </p>
          </div>
        </div>
        <p className="max-w-xs text-xs text-emerald-900/80">
          Los usos y ajustes negativos nunca pueden dejar el fondo por debajo de
          cero.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      ) : null}

      {mensaje ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {mensaje}
        </div>
      ) : null}

      <form onSubmit={enviarMovimiento} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reserva-tipo"
              className="text-sm font-medium text-slate-800"
            >
              Tipo de movimiento
            </label>
            <select
              id="reserva-tipo"
              value={tipoMovimiento}
              onChange={(evento) =>
                setTipoMovimiento(evento.target.value as TipoMovimientoReserva)
              }
              disabled={isPending}
              className={CLASE_CAMPO}
            >
              {TIPOS_MOVIMIENTO_RESERVA.map((valor) => (
                <option key={valor} value={valor}>
                  {etiquetaTipoMovimientoReserva(valor)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reserva-monto"
              className="text-sm font-medium text-slate-800"
            >
              Monto en pesos
            </label>
            <input
              id="reserva-monto"
              type="number"
              step={1}
              inputMode="numeric"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value)}
              placeholder={
                tipoMovimiento === "AJUSTE"
                  ? "Positivo o negativo, ej: -50000"
                  : "Entero mayor que cero"
              }
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reserva-anio"
              className="text-sm font-medium text-slate-800"
            >
              Año del movimiento
            </label>
            <input
              id="reserva-anio"
              type="number"
              min={2013}
              max={2100}
              step={1}
              value={anio}
              onChange={(evento) => setAnio(evento.target.value)}
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reserva-fecha"
              className="text-sm font-medium text-slate-800"
            >
              Fecha (opcional)
            </label>
            <input
              id="reserva-fecha"
              type="date"
              value={fecha}
              onChange={(evento) => setFecha(evento.target.value)}
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="reserva-socio"
              className="text-sm font-medium text-slate-800"
            >
              Socio asociado (opcional)
            </label>
            <select
              id="reserva-socio"
              value={socioId}
              onChange={(evento) => setSocioId(evento.target.value)}
              disabled={isPending}
              className={CLASE_CAMPO}
            >
              <option value="">Sin socio específico (movimiento general)</option>
              {socios.map((socio) => (
                <option key={socio.socio_id} value={socio.socio_id}>
                  {socio.nombre_completo}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="reserva-observaciones"
              className="text-sm font-medium text-slate-800"
            >
              Observaciones
            </label>
            <textarea
              id="reserva-observaciones"
              rows={2}
              maxLength={500}
              value={observaciones}
              onChange={(evento) => setObservaciones(evento.target.value)}
              placeholder="Motivo o concepto del movimiento"
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Registrando movimiento..." : "Registrar movimiento"}
        </button>
      </form>

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <h4 className="text-sm font-bold text-slate-900">Movimientos recientes</h4>
        {movimientosIniciales.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-center text-xs text-slate-600">
            Aún no hay movimientos registrados en el fondo de reserva.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-[560px] w-full divide-y divide-slate-200 text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2.5">
                    Fecha
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Tipo
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    Monto
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    Observaciones
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movimientosIniciales.map((movimiento) => (
                  <tr key={movimiento.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                      {formatearFechaISO(movimiento.fecha)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-800">
                      {etiquetaTipoMovimientoReserva(movimiento.tipo_movimiento)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-900">
                      {formatearCOP(movimiento.monto)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {movimiento.observaciones ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

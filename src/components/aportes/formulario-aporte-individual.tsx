"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import {
  registrarAporteIndividualAction,
} from "@/app/actions/aportes";
import { NOMBRES_MESES, formatearCOP } from "@/lib/aportes/formato";
import { ejecutarRegistroAporteIndividual } from "@/lib/aportes/flujos-admin";
import { obtenerCuotaMensual } from "@/lib/calculations";
import { TIPOS_APORTE, type TipoAporte } from "@/lib/types";

interface FormularioAporteIndividualProps {
  socios: ReadonlyArray<{
    socio_id: string;
    nombre_completo: string;
    identificacion: string;
  }>;
  periodoInicial?: { anio: number; mes: number };
}

const ETIQUETAS_TIPO: Record<TipoAporte, string> = {
  IGUALACION: "Igualación",
  MENSUAL: "Mensual",
  LIQUIDACION: "Liquidación",
};

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

export function FormularioAporteIndividual({
  socios,
  periodoInicial,
}: FormularioAporteIndividualProps) {
  const router = useRouter();
  const anioInicial = periodoInicial?.anio ?? 2026;
  const mesInicial = periodoInicial?.mes ?? 1;

  const [socioId, setSocioId] = useState(socios[0]?.socio_id ?? "");
  const [tipo, setTipo] = useState<TipoAporte>("IGUALACION");
  const [anio, setAnio] = useState(String(anioInicial));
  const [mes, setMes] = useState(String(mesInicial));
  const [monto, setMonto] = useState("");
  const [fechaPago, setFechaPago] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const anioNumerico = Number(anio);
  const cuotaSugeridaValida =
    anio.trim() !== "" &&
    Number.isInteger(anioNumerico) &&
    anioNumerico >= 2013 &&
    anioNumerico <= 2100
      ? obtenerCuotaMensual(anioNumerico)
      : null;

  const nombreSocioSeleccionado =
    socios.find((s) => s.socio_id === socioId)?.nombre_completo ??
    "Socio seleccionado";

  function enviarFormulario(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await ejecutarRegistroAporteIndividual({
        payload: {
          socio_id: socioId,
          anio,
          mes,
          tipo,
          monto,
          fecha_pago: fechaPago.trim() === "" ? undefined : fechaPago,
          observaciones,
        },
        nombreSocio: nombreSocioSeleccionado,
        confirmar: (texto) => window.confirm(texto),
        registrar: registrarAporteIndividualAction,
      });

      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        setMonto("");
        setFechaPago("");
        setObservaciones("");
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-4 space-y-1">
        <h3 className="text-base font-bold text-slate-900">
          Aporte individual (igualación o específico)
        </h3>
        <p className="text-xs text-slate-600 sm:text-sm">
          Registra aportes de igualación, cuotas individuales o liquidaciones
          con monto personalizado. Siempre pediremos tu confirmación.
        </p>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      ) : null}

      {mensaje ? (
        <div
          role="status"
          className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          {mensaje}
        </div>
      ) : null}

      <form onSubmit={enviarFormulario} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="individual-socio"
              className="text-sm font-medium text-slate-800"
            >
              Socio
            </label>
            <select
              id="individual-socio"
              value={socioId}
              onChange={(evento) => setSocioId(evento.target.value)}
              disabled={isPending || socios.length === 0}
              className={CLASE_CAMPO}
            >
              {socios.length === 0 ? (
                <option value="">Sin socios activos disponibles</option>
              ) : (
                socios.map((socio) => (
                  <option key={socio.socio_id} value={socio.socio_id}>
                    {`${socio.nombre_completo} · ${socio.identificacion}`}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="individual-tipo"
              className="text-sm font-medium text-slate-800"
            >
              Tipo de aporte
            </label>
            <select
              id="individual-tipo"
              value={tipo}
              onChange={(evento) => setTipo(evento.target.value as TipoAporte)}
              disabled={isPending}
              className={CLASE_CAMPO}
            >
              {TIPOS_APORTE.map((valor) => (
                <option key={valor} value={valor}>
                  {ETIQUETAS_TIPO[valor]}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500">
              La cuota mensual solo aplica a socios activos. La liquidación
              corresponde al cierre de aportes.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="individual-anio"
              className="text-sm font-medium text-slate-800"
            >
              Año
            </label>
            <input
              id="individual-anio"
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
              htmlFor="individual-mes"
              className="text-sm font-medium text-slate-800"
            >
              Mes
            </label>
            <select
              id="individual-mes"
              value={mes}
              onChange={(evento) => setMes(evento.target.value)}
              disabled={isPending}
              className={CLASE_CAMPO}
            >
              {NOMBRES_MESES.map((nombre, indice) => (
                <option key={nombre} value={String(indice + 1)}>
                  {nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="individual-monto"
              className="text-sm font-medium text-slate-800"
            >
              Monto
            </label>
            <input
              id="individual-monto"
              type="text"
              inputMode="numeric"
              value={monto}
              onChange={(evento) =>
                setMonto(evento.target.value.replace(/\D/g, ""))
              }
              placeholder="Solo pesos enteros, ej: 500000"
              disabled={isPending}
              className={CLASE_CAMPO}
            />
            {cuotaSugeridaValida !== null ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => setMonto(String(cuotaSugeridaValida))}
                className="self-start text-xs font-medium text-emerald-700 underline-offset-2 hover:underline"
              >
                {`Usar cuota del año (${formatearCOP(cuotaSugeridaValida)})`}
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="individual-fecha"
              className="text-sm font-medium text-slate-800"
            >
              Fecha de pago
            </label>
            <input
              id="individual-fecha"
              type="date"
              value={fechaPago}
              onChange={(evento) => setFechaPago(evento.target.value)}
              disabled={isPending}
              className={CLASE_CAMPO}
            />
            <p className="text-xs text-slate-500">
              Opcional: si la dejas vacía se usará la fecha de hoy.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label
              htmlFor="individual-observaciones"
              className="text-sm font-medium text-slate-800"
            >
              Observaciones
            </label>
            <textarea
              id="individual-observaciones"
              rows={2}
              maxLength={500}
              value={observaciones}
              onChange={(evento) => setObservaciones(evento.target.value)}
              placeholder="Detalle opcional del aporte"
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending || socios.length === 0}
          className="flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {isPending ? "Registrando aporte..." : "Registrar aporte individual"}
        </button>
      </form>
    </div>
  );
}

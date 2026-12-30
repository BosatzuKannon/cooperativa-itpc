"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { solicitarPrestamoAction } from "@/app/actions/prestamos";
import { ejecutarSolicitudPrestamo } from "@/lib/prestamos/flujos-prestamos";

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

interface FormularioSolicitudPrestamoProps {
  nombreSolicitante: string;
}

export function FormularioSolicitudPrestamo({
  nombreSolicitante,
}: FormularioSolicitudPrestamoProps) {
  const router = useRouter();
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await ejecutarSolicitudPrestamo({
        payload: {
          monto_solicitado: monto,
          motivo_solicitud: motivo,
        },
        nombreSolicitante,
        confirmar: (texto) => window.confirm(texto),
        solicitar: solicitarPrestamoAction,
      });

      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        setMonto("");
        setMotivo("");
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-slate-900">Nueva solicitud de préstamo</h3>
        <p className="text-sm text-slate-600">
          Registra tu solicitud para revisión del comité. El monto debe ser en pesos colombianos enteros.
        </p>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      ) : null}

      {mensaje ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
          {mensaje}
        </div>
      ) : null}

      <form onSubmit={enviar} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="solicitud-monto" className="text-sm font-medium text-slate-800">
              Monto solicitado
            </label>
            <input
              id="solicitud-monto"
              type="text"
              inputMode="numeric"
              value={monto}
              onChange={(evento) => setMonto(evento.target.value.replace(/\D/g, ""))}
              placeholder="Ej: 500000"
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="solicitud-motivo" className="text-sm font-medium text-slate-800">
              Motivo de la solicitud
            </label>
            <textarea
              id="solicitud-motivo"
              rows={3}
              maxLength={500}
              value={motivo}
              onChange={(evento) => setMotivo(evento.target.value)}
              placeholder="Describe brevemente para qué necesitas el préstamo"
              disabled={isPending}
              className={CLASE_CAMPO}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {isPending ? "Enviando solicitud..." : "Solicitar préstamo"}
        </button>
      </form>
    </div>
  );
}

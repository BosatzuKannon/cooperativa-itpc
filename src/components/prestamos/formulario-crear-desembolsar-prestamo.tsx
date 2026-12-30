"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { buscarPersonaPorCedulaAction, crearYDesembolsarPrestamoAction } from "@/app/actions/prestamos";
import { ejecutarCreacionDirectaPrestamo } from "@/lib/prestamos/flujos-prestamos";
import type { PersonaPorCedulaDatos } from "@/lib/prestamos/tipos";

const CLASE_CAMPO =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

interface FormularioCrearDesembolsarPrestamoProps {
  fechaHoyInicial: string;
}

export function FormularioCrearDesembolsarPrestamo({
  fechaHoyInicial,
}: FormularioCrearDesembolsarPrestamoProps) {
  const router = useRouter();
  const [identificacion, setIdentificacion] = useState("");
  const [nombreCompleto, setNombreCompleto] = useState("");
  const [telefono, setTelefono] = useState("");
  const [monto, setMonto] = useState("");
  const [tasa, setTasa] = useState("3");
  const [fechaDesembolso, setFechaDesembolso] = useState(fechaHoyInicial);
  const [motivo, setMotivo] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [persona, setPersona] = useState<PersonaPorCedulaDatos | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function buscarPersona() {
    setError(null);
    setMensaje(null);
    startTransition(async () => {
      const resultado = await buscarPersonaPorCedulaAction(identificacion);
      if (!resultado.ok) {
        setError(resultado.error);
        setPersona(null);
        return;
      }
      setPersona(resultado.data);
      if (resultado.data.found) {
        setNombreCompleto(resultado.data.nombre_completo ?? "");
        setTelefono(resultado.data.telefono ?? "");
        setMensaje("Persona encontrada. Puedes revisar los datos antes de desembolsar.");
      } else {
        setMensaje("No se encontró una persona registrada con esa cédula. Completa los datos para crearla.");
      }
    });
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await ejecutarCreacionDirectaPrestamo({
        payload: {
          identificacion,
          nombre_completo: nombreCompleto,
          telefono,
          monto_solicitado: monto,
          tasa_interes_mensual: tasa,
          fecha_desembolso: fechaDesembolso || undefined,
          motivo_solicitud: motivo,
          observaciones,
        },
        confirmar: (texto) => window.confirm(texto),
        crear: crearYDesembolsarPrestamoAction,
      });
      if (resultado.tipo === "registrado") {
        setMensaje(resultado.mensaje);
        setMonto("");
        setMotivo("");
        setObservaciones("");
        setPersona(null);
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-slate-900">Crear y desembolsar préstamo</h3>
        <p className="text-sm text-slate-600">Busca por cédula. Si la persona no existe, se registrará como prestatario externo.</p>
      </div>

      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</div> : null}
      {mensaje ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{mensaje}</div> : null}

      <form onSubmit={enviar} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-cedula" className="text-sm font-medium text-slate-800">Cédula</label>
            <div className="flex gap-2">
              <input id="crear-prestamo-cedula" value={identificacion} onChange={(e) => setIdentificacion(e.target.value.replace(/\D/g, ""))} className={CLASE_CAMPO} disabled={isPending} />
              <button type="button" onClick={buscarPersona} disabled={isPending} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60">
                Buscar
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-nombre" className="text-sm font-medium text-slate-800">Nombre completo</label>
            <input id="crear-prestamo-nombre" value={nombreCompleto} onChange={(e) => setNombreCompleto(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-telefono" className="text-sm font-medium text-slate-800">Teléfono</label>
            <input id="crear-prestamo-telefono" value={telefono} onChange={(e) => setTelefono(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-monto" className="text-sm font-medium text-slate-800">Monto solicitado</label>
            <input id="crear-prestamo-monto" type="text" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value.replace(/\D/g, ""))} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-tasa" className="text-sm font-medium text-slate-800">Tasa mensual (%)</label>
            <input id="crear-prestamo-tasa" type="text" inputMode="decimal" value={tasa} onChange={(e) => setTasa(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="crear-prestamo-fecha" className="text-sm font-medium text-slate-800">Fecha de desembolso</label>
            <input id="crear-prestamo-fecha" type="date" value={fechaDesembolso} onChange={(e) => setFechaDesembolso(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="crear-prestamo-motivo" className="text-sm font-medium text-slate-800">Motivo / referencia</label>
            <textarea id="crear-prestamo-motivo" rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="crear-prestamo-observaciones" className="text-sm font-medium text-slate-800">Observaciones</label>
            <textarea id="crear-prestamo-observaciones" rows={2} maxLength={500} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className={CLASE_CAMPO} disabled={isPending} />
          </div>
        </div>

        {persona?.found ? <p className="text-xs text-slate-600">Se usará la persona existente: {persona.nombre_completo ?? persona.identificacion}.</p> : null}

        <button type="submit" disabled={isPending} className="rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          {isPending ? "Procesando..." : "Crear y desembolsar préstamo"}
        </button>
      </form>
    </div>
  );
}

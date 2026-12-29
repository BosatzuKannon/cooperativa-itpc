"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, KeyRound, Loader2 } from "lucide-react";

import { checkCedulaAction, loginWithCedulaAction } from "@/app/actions/auth";
import { esPinValidoIngreso, interpretarResultadoCedula } from "@/lib/auth/login-flow";

export function LoginForm() {
  const [paso, setPaso] = useState<"cedula" | "pin">("cedula");
  const [cedula, setCedula] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputPinRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (paso === "pin") {
      inputPinRef.current?.focus();
    }
  }, [paso]);

  function manejarCambioCedula(valor: string) {
    setCedula(valor.replace(/\D/g, "").slice(0, 15));
    setError(null);
  }

  function manejarCambioPin(valor: string) {
    setPin(valor.replace(/\D/g, "").slice(0, 4));
    setError(null);
  }

  function volverACedula() {
    setPaso("cedula");
    setPin("");
    setError(null);
  }

  function enviarCedula(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);

    startTransition(async () => {
      try {
        const resultado = await checkCedulaAction(cedula);
        const decision = interpretarResultadoCedula(resultado);

        if (decision.accion === "mostrar_error") {
          setError(decision.mensaje);
          return;
        }

        if (decision.accion === "solicitar_pin") {
          setPin("");
          setPaso("pin");
          return;
        }

        const resultadoLogin = await loginWithCedulaAction(cedula);
        if (resultadoLogin.error) {
          setError(resultadoLogin.error);
        }
      } catch {
        setError(
          "No pudimos completar la verificación en este momento. Inténtalo de nuevo en unos segundos.",
        );
      }
    });
  }

  function enviarPin(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);

    if (!esPinValidoIngreso(pin)) {
      setError("Ingresa tu PIN de seguridad de exactamente 4 dígitos.");
      return;
    }

    startTransition(async () => {
      try {
        const resultado = await loginWithCedulaAction(cedula, pin);
        if (resultado.error) {
          setError(resultado.error);
        }
      } catch {
        setError(
          "No pudimos verificar tu PIN en este momento. Inténtalo de nuevo en unos segundos.",
        );
      }
    });
  }

  if (paso === "pin") {
    return (
      <form onSubmit={enviarPin} className="flex flex-col gap-5" noValidate>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold text-slate-900">
            Ingresa tu PIN de seguridad
          </h2>
          <p className="text-sm text-slate-600">
            Cédula verificada: <span className="font-medium">{cedula}</span>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="pin" className="text-sm font-medium text-slate-800">
            PIN de 4 dígitos
          </label>
          <div className="relative">
            <KeyRound
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={inputPinRef}
              id="pin"
              name="pin"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={4}
              value={pin}
              onChange={(evento) => manejarCambioPin(evento.target.value)}
              placeholder="••••"
              aria-describedby="pin-ayuda"
              aria-invalid={Boolean(error)}
              disabled={isPending}
              className="w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-4 text-lg tracking-[0.4em] text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
            />
          </div>
          <p id="pin-ayuda" className="text-xs text-slate-500">
            Usa tu clave personal de cuatro números para ingresar.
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

        <button
          type="submit"
          disabled={isPending}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              Verificando...
            </>
          ) : (
            <>
              Ingresar al fondo
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </>
          )}
        </button>

        <button
          type="button"
          onClick={volverACedula}
          disabled={isPending}
          className="flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-60"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Cambiar número de cédula
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={enviarCedula} className="flex flex-col gap-5" noValidate>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-slate-900">Bienvenido</h2>
        <p className="text-sm text-slate-600">
          Escribe tu número de cédula para ingresar a tu panel.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="identificacion" className="text-sm font-medium text-slate-800">
          Número de cédula
        </label>
        <input
          id="identificacion"
          name="identificacion"
          type="text"
          inputMode="numeric"
          autoComplete="username"
          maxLength={15}
          value={cedula}
          onChange={(evento) => manejarCambioCedula(evento.target.value)}
          placeholder="Solo números, sin puntos ni guiones"
          aria-describedby="identificacion-ayuda"
          aria-invalid={Boolean(error)}
          disabled={isPending}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
        />
        <p id="identificacion-ayuda" className="text-xs text-slate-500">
          Te pediremos tu PIN de 4 dígitos únicamente si tu perfil lo requiere.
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

      <button
        type="submit"
        disabled={isPending || cedula.length === 0}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Verificando...
          </>
        ) : (
          <>
            Continuar
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </>
        )}
      </button>
    </form>
  );
}

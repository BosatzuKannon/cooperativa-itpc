import type { ReactNode } from "react";
import {
  Coins,
  HandCoins,
  PiggyBank,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { formatearCOP } from "@/lib/aportes/formato";
import type { ResumenCooperativa } from "@/lib/aportes/tipos";

interface ResumenCooperativaSectionProps {
  resumen: ResumenCooperativa | null;
  errorResumen?: string | null;
}

function TarjetaIndicador({
  titulo,
  valor,
  detalle,
  icono,
  destacado = false,
}: {
  titulo: string;
  valor: string;
  detalle: string;
  icono: ReactNode;
  destacado?: boolean;
}) {
  return (
    <div
      className={`flex flex-col justify-between rounded-xl border p-4 ${
        destacado
          ? "border-emerald-300 bg-emerald-50/70"
          : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-700">{titulo}</p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            destacado
              ? "bg-emerald-600 text-white"
              : "bg-emerald-100 text-emerald-700"
          }`}
        >
          {icono}
        </span>
      </div>
      <p className="mt-3 text-xl font-bold text-slate-900 sm:text-2xl">{valor}</p>
      <p className="mt-1 text-xs text-slate-500">{detalle}</p>
    </div>
  );
}

export function ResumenCooperativaSection({
  resumen,
  errorResumen,
}: ResumenCooperativaSectionProps) {
  if (!resumen) {
    if (errorResumen) {
      return (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          {errorResumen}
        </div>
      );
    }
    return (
      <p
        role="status"
        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600"
      >
        Los indicadores consolidados se mostrarán cuando estén disponibles.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <TarjetaIndicador
          titulo="Total de Aportes"
          valor={formatearCOP(resumen.total_aportes)}
          detalle="Aportes históricos acumulados de los socios"
          icono={<Wallet className="h-5 w-5" aria-hidden="true" />}
        />
        <TarjetaIndicador
          titulo="Cartera Activa"
          valor={formatearCOP(resumen.cartera_activa)}
          detalle="Saldo de capital de préstamos activos y en mora"
          icono={<HandCoins className="h-5 w-5" aria-hidden="true" />}
        />
        <TarjetaIndicador
          titulo="Intereses Cobrados"
          valor={formatearCOP(resumen.intereses_cobrados)}
          detalle="Rendimientos recibidos por intereses de préstamos"
          icono={<TrendingUp className="h-5 w-5" aria-hidden="true" />}
        />
        <TarjetaIndicador
          titulo="Fondo de Reserva"
          valor={formatearCOP(resumen.fondo_reserva)}
          detalle="Saldo reservado según movimientos registrados"
          icono={<PiggyBank className="h-5 w-5" aria-hidden="true" />}
        />
        <TarjetaIndicador
          titulo="Efectivo Disponible"
          valor={formatearCOP(resumen.efectivo_disponible)}
          detalle="Liquidez estimada luego de separar el fondo de reserva"
          destacado
          icono={<Coins className="h-5 w-5" aria-hidden="true" />}
        />
      </div>
      <p className="text-xs text-slate-500">
        Indicadores informativos en pesos colombianos (solo lectura). El fondo de
        reserva ya está descontado del efectivo disponible.
      </p>
    </div>
  );
}

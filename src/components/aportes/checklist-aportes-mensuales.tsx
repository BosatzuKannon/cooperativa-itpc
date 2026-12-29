"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock, Search, Users } from "lucide-react";

import {
  getChecklistAportesMensualesAction,
  registrarAportesMensualesAction,
} from "@/app/actions/aportes";
import {
  NOMBRES_MESES,
  formatearCOP,
  formatearFechaISO,
  obtenerNombreMes,
} from "@/lib/aportes/formato";
import {
  aplicarPagoEnChecklist,
  marcarSocioPagadoChecklist,
  registrarPendientesLoteChecklist,
} from "@/lib/aportes/flujos-admin";
import type {
  ChecklistAportesDatos,
  ItemChecklistAportes,
} from "@/lib/aportes/tipos";

interface ChecklistAportesMensualesProps {
  inicial: ChecklistAportesDatos | null;
  errorInicial?: string | null;
  periodoPorDefecto?: { anio: number; mes: number };
}

const CLASE_INPUT =
  "rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

export function ChecklistAportesMensuales({
  inicial,
  errorInicial,
  periodoPorDefecto,
}: ChecklistAportesMensualesProps) {
  const router = useRouter();
  const anioBase = inicial?.anio ?? periodoPorDefecto?.anio ?? 2026;
  const mesBase = inicial?.mes ?? periodoPorDefecto?.mes ?? 1;

  const [anio, setAnio] = useState(anioBase);
  const [mes, setMes] = useState(mesBase);
  const [checklist, setChecklist] = useState<ChecklistAportesDatos | null>(inicial);
  const [ultimoInicial, setUltimoInicial] = useState(inicial);
  const [error, setError] = useState<string | null>(
    inicial ? null : (errorInicial ?? null),
  );
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [filtro, setFiltro] = useState("");
  const [isPending, startTransition] = useTransition();

  if (ultimoInicial !== inicial) {
    setUltimoInicial(inicial);
    if (inicial && inicial.anio === anio && inicial.mes === mes) {
      setChecklist(inicial);
    }
  }

  const anioFinalSelector = Math.max(2035, anioBase + 5, anio);
  const aniosDisponibles: number[] = [];
  for (let valor = 2013; valor <= anioFinalSelector; valor += 1) {
    aniosDisponibles.push(valor);
  }

  const datosVisibles =
    checklist && checklist.anio === anio && checklist.mes === mes
      ? checklist
      : null;

  const filtroNormalizado = filtro.trim().toLowerCase();
  const sociosFiltrados = datosVisibles
    ? datosVisibles.socios.filter(
        (item) =>
          filtroNormalizado.length === 0 ||
          item.nombre_completo.toLowerCase().includes(filtroNormalizado) ||
          item.identificacion.toLowerCase().includes(filtroNormalizado),
      )
    : [];

  function cargarPeriodo(nuevoAnio: number, nuevoMes: number) {
    setAnio(nuevoAnio);
    setMes(nuevoMes);
    setChecklist(null);
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      try {
        const respuesta = await getChecklistAportesMensualesAction(
          nuevoAnio,
          nuevoMes,
        );
        if (!respuesta.ok) {
          setError(respuesta.error);
          return;
        }
        setChecklist(respuesta.data);
      } catch {
        setError(
          "No pudimos consultar el listado de aportes del período seleccionado. Intenta nuevamente.",
        );
      }
    });
  }

  function manejarPagoIndividual(item: ItemChecklistAportes) {
    if (!datosVisibles) return;
    const periodoActual = datosVisibles;
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await marcarSocioPagadoChecklist({
        socio: item,
        anio: periodoActual.anio,
        mes: periodoActual.mes,
        cuotaSugerida: periodoActual.cuota_sugerida,
        confirmar: (texto) => window.confirm(texto),
        registrar: registrarAportesMensualesAction,
      });

      if (resultado.tipo === "actualizado") {
        setChecklist((prev) =>
          prev
            ? aplicarPagoEnChecklist(
                prev,
                resultado.socioIdsRegistrados,
                resultado.montoRegistrado,
              )
            : prev,
        );
        setMensaje(resultado.mensaje);
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  function manejarRegistroLote() {
    if (!datosVisibles) return;
    const periodoActual = datosVisibles;
    setError(null);
    setMensaje(null);

    startTransition(async () => {
      const resultado = await registrarPendientesLoteChecklist({
        checklist: periodoActual,
        confirmar: (texto) => window.confirm(texto),
        registrar: registrarAportesMensualesAction,
      });

      if (resultado.tipo === "actualizado") {
        setChecklist((prev) =>
          prev
            ? aplicarPagoEnChecklist(
                prev,
                resultado.socioIdsRegistrados,
                resultado.montoRegistrado,
              )
            : prev,
        );
        setMensaje(resultado.mensaje);
        router.refresh();
      } else if (resultado.tipo === "error") {
        setError(resultado.error);
      }
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
          <div className="flex flex-col gap-1">
            <label
              htmlFor="checklist-mes"
              className="text-xs font-semibold text-slate-700"
            >
              Mes
            </label>
            <select
              id="checklist-mes"
              value={mes}
              disabled={isPending}
              onChange={(evento) =>
                cargarPeriodo(anio, Number(evento.target.value))
              }
              className={CLASE_INPUT}
            >
              {NOMBRES_MESES.map((nombre, indice) => (
                <option key={nombre} value={indice + 1}>
                  {nombre}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label
              htmlFor="checklist-anio"
              className="text-xs font-semibold text-slate-700"
            >
              Año
            </label>
            <select
              id="checklist-anio"
              value={anio}
              disabled={isPending}
              onChange={(evento) =>
                cargarPeriodo(Number(evento.target.value), mes)
              }
              className={CLASE_INPUT}
            >
              {aniosDisponibles.map((valor) => (
                <option key={valor} value={valor}>
                  {valor}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2 flex flex-col gap-1 sm:w-64">
            <label
              htmlFor="checklist-buscar"
              className="text-xs font-semibold text-slate-700"
            >
              Buscar socio
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="checklist-buscar"
                type="search"
                value={filtro}
                onChange={(evento) => setFiltro(evento.target.value)}
                placeholder="Nombre o cédula"
                className={`w-full pl-9 ${CLASE_INPUT}`}
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={manejarRegistroLote}
          disabled={isPending || !datosVisibles || datosVisibles.total_pendientes === 0}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          Registrar todos los pendientes
        </button>
      </div>

      {datosVisibles ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium sm:text-sm">
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">
            {`Pagados: ${datosVisibles.total_pagados}`}
          </span>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">
            {`Pendientes: ${datosVisibles.total_pendientes}`}
          </span>
          <span className="text-slate-700">
            {`Cuota sugerida: ${formatearCOP(datosVisibles.cuota_sugerida)}`}
          </span>
        </div>
      ) : null}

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
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {mensaje}
        </div>
      ) : null}

      {isPending && !datosVisibles ? (
        <p role="status" className="py-4 text-center text-sm text-slate-600">
          Cargando listado de socios...
        </p>
      ) : null}

      {datosVisibles ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-[680px] w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Socio
                </th>
                <th scope="col" className="px-4 py-3">
                  Cédula
                </th>
                <th scope="col" className="px-4 py-3">
                  Estado
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Monto
                </th>
                <th scope="col" className="px-4 py-3">
                  Fecha de pago
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Acción
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sociosFiltrados.map((item) => (
                <tr key={item.socio_id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {item.nombre_completo}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {item.identificacion}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {item.pagado ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pagado</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pendiente</span>
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-800">
                    {item.pagado
                      ? formatearCOP(item.monto ?? datosVisibles.cuota_sugerida)
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                    {item.fecha_pago ? formatearFechaISO(item.fecha_pago) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {item.pagado ? (
                      <span className="text-xs font-medium text-emerald-700">
                        Al día
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => manejarPagoIndividual(item)}
                        aria-label={`Marcar como pagado a ${item.nombre_completo} en ${obtenerNombreMes(mes)} de ${anio}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Pagado
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {sociosFiltrados.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-slate-500">
              No se encontraron socios activos que coincidan con la búsqueda.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

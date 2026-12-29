"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Landmark, LogOut, Menu, X } from "lucide-react";

import { logoutAction } from "@/app/actions/auth";
import { obtenerEtiquetaRol, obtenerNavegacionPorRol } from "@/lib/auth/navigation";
import type { RolUsuario } from "@/lib/types";

interface AppShellProps {
  nombreCompleto: string;
  rol: RolUsuario;
  esComite: boolean;
  children?: ReactNode;
}

export function AppShell({
  nombreCompleto,
  rol,
  esComite,
  children,
}: AppShellProps) {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const pathname = usePathname();
  const rutaActual = pathname ?? "";
  const items = obtenerNavegacionPorRol(rol, esComite);
  const etiquetaRol = obtenerEtiquetaRol(rol, esComite);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 md:flex">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold text-slate-900">Fondo ITPC</span>
        </div>
        <button
          type="button"
          aria-expanded={menuAbierto}
          aria-controls="menu-navegacion-lateral"
          aria-label={menuAbierto ? "Cerrar menú de navegación" : "Abrir menú de navegación"}
          onClick={() => setMenuAbierto((valor) => !valor)}
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 transition hover:bg-slate-100"
        >
          {menuAbierto ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </header>

      <aside
        id="menu-navegacion-lateral"
        className={`${
          menuAbierto ? "block" : "hidden"
        } w-full shrink-0 border-b border-slate-200 bg-white md:flex md:min-h-screen md:w-72 md:flex-col md:border-b-0 md:border-r`}
      >
        <div className="hidden items-center gap-3 px-6 py-6 md:flex">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-bold text-slate-900">Fondo ITPC</p>
            <p className="text-xs text-slate-500">Cooperativa de ahorro y crédito</p>
          </div>
        </div>

        <div className="mx-4 mt-4 rounded-xl bg-slate-50 p-4 md:mx-4 md:mt-0">
          <p className="truncate text-sm font-semibold text-slate-900" title={nombreCompleto}>
            {nombreCompleto}
          </p>
          <span className="mt-2 inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            {etiquetaRol}
          </span>
        </div>

        <nav aria-label="Navegación principal" className="px-3 py-4">
          <ul className="flex flex-col gap-1">
            {items.map((item) => {
              const esActivo = item.href === rutaActual;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={esActivo ? "page" : undefined}
                    onClick={() => setMenuAbierto(false)}
                    className={`block rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                      esActivo
                        ? "bg-emerald-50 text-emerald-800"
                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    {item.etiqueta}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-auto p-4">
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        <footer className="border-t border-slate-200 bg-white px-4 py-4 text-center text-xs text-slate-500 sm:px-6">
          Fondo ITPC · Plataforma de gestión cooperativa
        </footer>
      </div>
    </div>
  );
}

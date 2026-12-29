import { Landmark } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";

export default function HomePage() {
  return (
    <main className="flex min-h-screen w-full flex-1 flex-col items-center justify-center px-4 py-10 sm:py-16">
      <div className="w-full max-w-md">
        <header className="mb-8 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm">
            <Landmark className="h-8 w-8" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">
            Fondo ITPC
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cooperativa de ahorro y crédito
          </p>
        </header>

        <section
          aria-label="Acceso al sistema"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
        >
          <LoginForm />
        </section>

        <p className="mt-6 text-center text-xs text-slate-500">
          Acceso seguro para socios, integrantes del comité y usuarios del fondo.
        </p>
      </div>
    </main>
  );
}

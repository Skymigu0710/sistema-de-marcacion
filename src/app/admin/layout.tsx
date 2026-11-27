import Link from "next/link";
import { requireRole } from "@/server/session";
import { logout } from "../actions/auth";

export const dynamic = "force-dynamic";

const NAV = [
  ["/admin", "Hoy"],
  ["/admin/employees", "Trabajadores"],
  ["/admin/shifts", "Turnos"],
  ["/admin/permissions", "Permisos"],
  ["/admin/overtime", "Horas extras"],
  ["/admin/attendance", "Asistencia"],
  ["/admin/report", "Reporte"],
  ["/admin/settings", "Ajustes"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const s = await requireRole("ADMIN");
  const trialDays =
    s.company.subscriptionStatus === "TRIAL" && s.company.trialEndsAt
      ? Math.ceil((s.company.trialEndsAt.getTime() - Date.now()) / 86400000)
      : null;

  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-4 pb-10">
      <header className="flex items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{s.company.name}</h1>
          <p className="truncate text-xs text-slate-500">{s.user.name}</p>
        </div>
        <form action={logout}>
          <button className="btn btn-secondary px-3 py-2 text-sm">Salir</button>
        </form>
      </header>

      <nav className="-mx-4 mb-4 overflow-x-auto px-4" aria-label="Menú">
        <ul className="flex gap-2 whitespace-nowrap">
          {NAV.map(([href, label]) => (
            <li key={href}>
              <Link href={href} className="btn btn-secondary px-3 py-2 text-sm">
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {s.access !== "FULL" && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Tu suscripción no está activa: solo puedes consultar información. Renueva el pago para volver a editar.
        </p>
      )}
      {trialDays !== null && trialDays > 0 && (
        <p className="mb-4 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
          Prueba gratis: te quedan {trialDays} {trialDays === 1 ? "día" : "días"}.
        </p>
      )}
      {children}
    </div>
  );
}

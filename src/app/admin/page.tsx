import Link from "next/link";
import { timeOf } from "@/lib/format";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";

export default async function AdminToday() {
  const { company } = await requireRole("ADMIN");
  const since = new Date(Date.now() - 24 * 3600000);
  const [employees, entries, pending] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id, active: true }, orderBy: { name: "asc" } }),
    prisma.timeEntry.findMany({ where: { companyId: company.id, at: { gte: since } }, orderBy: { at: "asc" } }),
    prisma.overtimeRecord.count({ where: { companyId: company.id, status: "PENDING" } }),
  ]);

  return (
    <div className="space-y-4">
      {pending > 0 && (
        <Link href="/admin/overtime" className="block rounded-lg bg-amber-50 px-3 py-3 text-sm text-amber-800">
          Tienes {pending} {pending === 1 ? "solicitud" : "solicitudes"} de horas extras por revisar.
        </Link>
      )}
      <section className="card">
        <h2 className="mb-3 font-semibold">Estado de hoy (últimas 24 h)</h2>
        {employees.length === 0 ? (
          <p className="text-sm text-slate-600">
            Aún no tienes trabajadores. <Link className="font-semibold text-indigo-600" href="/admin/employees">Agrega el primero</Link>.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {employees.map((e) => {
              const mine = entries.filter((x) => x.employeeId === e.id);
              const last = mine[mine.length - 1];
              const label = !last
                ? { t: "Sin marcar", c: "bg-slate-100 text-slate-600" }
                : last.kind === "IN"
                  ? { t: `Trabajando desde ${timeOf(last.at, company.timezone)}`, c: "bg-emerald-50 text-emerald-700" }
                  : { t: `Salió ${timeOf(last.at, company.timezone)}`, c: "bg-slate-100 text-slate-700" };
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="font-medium">{e.name}</span>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${label.c}`}>{label.t}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

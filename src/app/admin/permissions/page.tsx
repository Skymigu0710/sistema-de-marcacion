import { Form } from "@/components/form";
import { localDateStr } from "@/lib/time";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { createPermission, deletePermission } from "../../actions/admin";

export default async function PermissionsPage() {
  const { company } = await requireRole("ADMIN");
  const today = localDateStr(new Date(), company.timezone);
  const [employees, perms] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id, active: true }, orderBy: { name: "asc" } }),
    prisma.earlyClockPermission.findMany({
      where: { companyId: company.id, date: { gte: today } },
      include: { employee: true },
      orderBy: { date: "asc" },
    }),
  ]);

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-1 font-semibold">Permitir marcar antes del horario</h2>
        <p className="mb-3 text-sm text-slate-600">
          Por defecto el trabajador no puede marcar antes de su hora de entrada. Asigna un día para que pueda hacerlo.
        </p>
        <Form action={createPermission} submit="Asignar permiso" className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="employeeId">Trabajador</label>
            <select id="employeeId" name="employeeId" required className="input">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="date">Día</label>
            <input id="date" name="date" type="date" defaultValue={today} min={today} required className="input" />
          </div>
        </Form>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Permisos vigentes</h2>
        {perms.length === 0 ? (
          <p className="text-sm text-slate-500">No hay permisos asignados.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {perms.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm">
                  <span className="font-medium">{p.employee.name}</span> · {p.date}
                </span>
                <Form action={deletePermission} submit="Quitar" submitClassName="btn btn-danger px-3 py-2 text-sm" className="">
                  <input type="hidden" name="id" value={p.id} />
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

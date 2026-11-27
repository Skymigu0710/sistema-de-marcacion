import { Form } from "@/components/form";
import { money } from "@/lib/format";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { createEmployee, resetEmployeePassword, updateEmployee } from "../../actions/admin";

export default async function EmployeesPage() {
  const { company } = await requireRole("ADMIN");
  const [employees, shifts] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id }, include: { user: true }, orderBy: { name: "asc" } }),
    prisma.shift.findMany({ where: { companyId: company.id }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-3 font-semibold">Agregar trabajador</h2>
        <Form action={createEmployee} submit="Crear trabajador" className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="name">Nombre completo</label>
            <input id="name" name="name" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="documentId">DNI (opcional)</label>
            <input id="documentId" name="documentId" inputMode="numeric" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="email">Correo (para entrar)</label>
            <input id="email" name="email" type="email" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="password">Contraseña temporal</label>
            <input id="password" name="password" minLength={8} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="salary">Sueldo mensual (S/)</label>
            <input id="salary" name="salary" inputMode="decimal" placeholder="1500.00" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="shiftId">Turno</label>
            <select id="shiftId" name="shiftId" required className="input">
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </Form>
      </section>

      <section className="space-y-3">
        {employees.map((e) => (
          <details key={e.id} className="card">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {e.name} {!e.active && <span className="text-sm font-normal text-red-600">(inactivo)</span>}
              </span>
              <span className="text-sm text-slate-600">{money(e.monthlySalaryCents, company.currency)}</span>
            </summary>
            <p className="mt-2 text-sm text-slate-500">{e.user.email}</p>
            <Form action={updateEmployee} submit="Guardar cambios" className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="id" value={e.id} />
              <div>
                <label className="label">Sueldo mensual (S/)</label>
                <input name="salary" inputMode="decimal" defaultValue={(e.monthlySalaryCents / 100).toFixed(2)} required className="input" />
              </div>
              <div>
                <label className="label">Turno</label>
                <select name="shiftId" defaultValue={e.shiftId} className="input">
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input type="checkbox" name="active" defaultChecked={e.active} className="h-5 w-5" /> Activo
              </label>
            </Form>
            <Form action={resetEmployeePassword} submit="Restablecer contraseña" submitClassName="btn btn-secondary" className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
              <input type="hidden" name="id" value={e.id} />
              <div className="grow">
                <label className="label">Nueva contraseña temporal</label>
                <input name="password" minLength={8} required className="input" />
              </div>
            </Form>
          </details>
        ))}
      </section>
    </div>
  );
}

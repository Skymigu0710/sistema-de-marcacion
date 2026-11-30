import { AttendanceLog, ManualEntryButton } from "@/components/attendance-log";
import { localDateStr } from "@/lib/time";
import { buildAttendanceLog, resolveMonth } from "@/server/attendance-log";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";

export default async function LogPage({ searchParams }: { searchParams: Promise<{ month?: string; employeeId?: string }> }) {
  const { company } = await requireRole("ADMIN");
  const sp = await searchParams;
  const m = resolveMonth(sp.month, company.timezone);
  const employees = await prisma.employee.findMany({ where: { companyId: company.id }, orderBy: { name: "asc" } });
  // Solo se acepta un trabajador de esta empresa; cualquier otro valor se ignora.
  const employeeId = employees.find((e) => e.id === sp.employeeId)?.id;
  const rows = await buildAttendanceLog(company, m.from, m.to, employeeId);

  return (
    <div className="space-y-4">
      <section className="card">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="month">Mes</label>
            <input id="month" name="month" type="month" defaultValue={m.key} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="employeeId">Trabajador</label>
            <select id="employeeId" name="employeeId" defaultValue={employeeId ?? ""} className="input">
              <option value="">Todos</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <button className="btn btn-secondary">Ver</button>
        </form>
      </section>
      <section className="card">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Registro de entradas y salidas</h2>
          <ManualEntryButton
            employees={employees.filter((e) => e.active).map((e) => ({ id: e.id, name: e.name }))}
            defaultDate={localDateStr(new Date(), company.timezone)}
          />
        </div>
        <p className="mb-2 text-sm text-slate-500">Toca un día para ver su resumen, corregir tardanzas o agregar marcaciones.</p>
        <AttendanceLog rows={rows} showName editable />
      </section>
    </div>
  );
}

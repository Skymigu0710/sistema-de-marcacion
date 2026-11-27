import { Form } from "@/components/form";
import { timeOf } from "@/lib/format";
import { localDateStr } from "@/lib/time";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { addManualEntry, deleteEntry } from "../../actions/admin";

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { company } = await requireRole("ADMIN");
  const sp = await searchParams;
  const today = localDateStr(new Date(), company.timezone);
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const tz = company.timezone;

  const [employees, entries] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id, active: true }, orderBy: { name: "asc" } }),
    prisma.timeEntry.findMany({
      where: { companyId: company.id, workDate: date },
      include: { employee: true },
      orderBy: { at: "asc" },
    }),
  ]);

  return (
    <div className="space-y-4">
      <section className="card">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="date">Día</label>
            <input id="date" name="date" type="date" defaultValue={date} className="input" />
          </div>
          <button className="btn btn-secondary">Ver</button>
        </form>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Marcaciones del {date}</h2>
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">No hay marcaciones ese día.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {entries.map((e) => (
              <li key={e.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="font-medium">{e.employee.name}</span> ·{" "}
                    <span className={e.kind === "IN" ? "text-emerald-700" : "text-rose-700"}>
                      {e.kind === "IN" ? "Entrada" : "Salida"}
                    </span>{" "}
                    {timeOf(e.at, tz)}
                    {e.source === "ADMIN" && <span className="text-slate-500"> (manual: {e.note})</span>}
                  </span>
                </div>
                <Form action={deleteEntry} submit="Eliminar" submitClassName="btn btn-danger px-3 py-2 text-sm" className="mt-2 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <input name="reason" placeholder="Motivo" required minLength={3} className="input max-w-xs" aria-label="Motivo" />
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Agregar marcación manual</h2>
        <Form action={addManualEntry} submit="Agregar" className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="date" value={date} />
          <div>
            <label className="label" htmlFor="employeeId">Trabajador</label>
            <select id="employeeId" name="employeeId" required className="input">
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="kind">Tipo</label>
            <select id="kind" name="kind" className="input">
              <option value="IN">Entrada</option>
              <option value="OUT">Salida</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="time">Hora</label>
            <input id="time" name="time" type="time" required className="input" />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="nextDay" className="h-5 w-5" /> Es del día siguiente (turno nocturno)
          </label>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="reason">Motivo</label>
            <input id="reason" name="reason" required minLength={3} className="input" />
          </div>
        </Form>
      </section>
    </div>
  );
}

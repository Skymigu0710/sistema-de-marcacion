import { Form } from "@/components/form";
import { duration } from "@/lib/format";
import { localDateStr } from "@/lib/time";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { assignOvertime, decideOvertime } from "../../actions/admin";

const STATUS = { PENDING: "Pendiente", APPROVED: "Aprobada", REJECTED: "Rechazada" } as const;

export default async function OvertimePage() {
  const { company } = await requireRole("ADMIN");
  const today = localDateStr(new Date(), company.timezone);
  const [employees, records] = await Promise.all([
    prisma.employee.findMany({ where: { companyId: company.id, active: true }, orderBy: { name: "asc" } }),
    prisma.overtimeRecord.findMany({
      where: { companyId: company.id },
      include: { employee: true },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 60,
    }),
  ]);
  const pending = records.filter((r) => r.status === "PENDING");
  const rest = records.filter((r) => r.status !== "PENDING");

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-3 font-semibold">Pendientes de revisar</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-slate-500">No hay horas extras pendientes.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {pending.map((r) => (
              <li key={r.id} className="py-3">
                <p className="font-medium">{r.employee.name}</p>
                <p className="text-sm text-slate-600">{r.date} · {duration(r.minutes)} (detectadas por el sistema)</p>
                <div className="mt-2 flex gap-2">
                  {(["APPROVED", "REJECTED"] as const).map((d) => (
                    <Form
                      key={d}
                      action={decideOvertime}
                      submit={d === "APPROVED" ? "Aprobar" : "Rechazar"}
                      submitClassName={d === "APPROVED" ? "btn btn-primary px-4 py-2 text-sm" : "btn btn-danger px-4 py-2 text-sm"}
                      className=""
                    >
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="decision" value={d} />
                    </Form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Asignar horas extras</h2>
        <Form action={assignOvertime} submit="Asignar" className="grid gap-3 sm:grid-cols-2">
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
            <input id="date" name="date" type="date" defaultValue={today} required className="input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="hours">Horas</label>
              <input id="hours" name="hours" type="number" min={0} max={24} defaultValue={1} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="minutes">Minutos</label>
              <input id="minutes" name="minutes" type="number" min={0} max={59} defaultValue={0} className="input" />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="note">Nota (opcional)</label>
            <input id="note" name="note" className="input" />
          </div>
        </Form>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Historial</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {rest.map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{r.employee.name}</span> · {r.date} · {duration(r.minutes)}
                {r.origin === "ASSIGNED" && " · asignada"}
              </span>
              <span className={r.status === "APPROVED" ? "text-emerald-700" : "text-slate-500"}>{STATUS[r.status]}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

import { Form } from "@/components/form";
import { absentDates, occurrenceFor } from "@/domain/schedule";
import { addDays, localDateStr } from "@/lib/time";
import { toDomainShift } from "@/server/clock";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { createPermission, deletePermission } from "../../actions/admin";

export default async function PermissionsPage() {
  const { company } = await requireRole("ADMIN");
  const today = localDateStr(new Date(), company.timezone);
  const now = new Date();
  const [employees, perms, recentIns] = await Promise.all([
    prisma.employee.findMany({
      where: { companyId: company.id, active: true },
      include: { shift: true },
      orderBy: { name: "asc" },
    }),
    prisma.earlyClockPermission.findMany({
      where: { companyId: company.id, date: { gte: today } },
      include: { employee: true },
      orderBy: { date: "asc" },
    }),
    prisma.timeEntry.findMany({
      where: { companyId: company.id, kind: "IN", workDate: { in: [addDays(today, -1), today] } },
      select: { employeeId: true, workDate: true },
    }),
  ]);
  const permittedToday = new Set(perms.filter((p) => p.date === today).map((p) => p.employeeId));
  // Trabajadores con falta hoy (o en un turno nocturno que empezó ayer) que aún no fueron habilitados.
  const absentNow = employees.filter((e) => {
    if (permittedToday.has(e.id)) return false;
    const shift = toDomainShift(e.shift);
    return (
      absentDates({
        shift,
        tz: company.timezone,
        from: addDays(today, -1),
        to: today,
        now,
        afterMinutes: company.absenceAfterMinutes,
        since: e.createdAt,
        workedDates: recentIns.filter((x) => x.employeeId === e.id).map((x) => x.workDate),
      }).some((d) => {
        const occ = occurrenceFor(shift, d, company.timezone);
        return occ !== null && occ.end.getTime() > now.getTime(); // solo turnos que aún no terminaron
      })
    );
  });

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-1 font-semibold">Faltas de hoy</h2>
        <p className="mb-3 text-sm text-slate-600">
          Si un trabajador no marca entrada hasta {company.absenceAfterMinutes} min después del inicio de su turno, queda con falta y ya no puede marcar. Habilítalo
          aquí si debe hacerlo (si marca, se le cuenta tardanza en lugar de falta).
        </p>
        {absentNow.length === 0 ? (
          <p className="text-sm text-slate-500">No hay trabajadores con falta ahora.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {absentNow.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm font-medium">{e.name}</span>
                <Form action={createPermission} submit="Habilitar para marcar" submitClassName="btn btn-primary px-3 py-2 text-sm" className="">
                  <input type="hidden" name="employeeId" value={e.id} />
                  <input type="hidden" name="date" value={today} />
                </Form>
              </li>
            ))}
          </ul>
        )}
      </section>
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

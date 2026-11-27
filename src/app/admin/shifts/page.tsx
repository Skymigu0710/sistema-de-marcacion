import { Form } from "@/components/form";
import { duration, minuteToHHMM, WEEKDAYS } from "@/lib/format";
import { shiftDailyMinutes } from "@/domain/schedule";
import { toDomainShift } from "@/server/clock";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { createShift } from "../../actions/admin";

export default async function ShiftsPage() {
  const { company } = await requireRole("ADMIN");
  const shifts = await prisma.shift.findMany({ where: { companyId: company.id }, orderBy: { name: "asc" } });

  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-3 font-semibold">Nuevo turno</h2>
        <Form action={createShift} submit="Crear turno" className="space-y-3">
          <div>
            <label className="label" htmlFor="name">Nombre</label>
            <input id="name" name="name" placeholder="Ej. Cajeros 12 horas" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="type">Tipo</label>
            <select id="type" name="type" className="input" defaultValue="FIXED">
              <option value="FIXED">Horario fijo (8 h, 12 h, part-time, etc.)</option>
              <option value="FLEXIBLE">Sin horario fijo (meta de horas por día)</option>
            </select>
          </div>
          <fieldset>
            <legend className="label">Días de trabajo</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d, i) => (
                <label key={d} className="flex min-h-11 items-center gap-2 rounded-lg bg-slate-100 px-3 text-sm">
                  <input type="checkbox" name="days" value={i} defaultChecked={i >= 1 && i <= 5} className="h-5 w-5" /> {d}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="start">Entrada (solo fijo)</label>
              <input id="start" name="start" type="time" defaultValue="08:00" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="end">Salida (solo fijo)</label>
              <input id="end" name="end" type="time" defaultValue="16:00" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="tolerance">Tolerancia (min)</label>
              <input id="tolerance" name="tolerance" type="number" min={0} max={120} defaultValue={5} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="targetHours">Meta diaria (h, solo flexible)</label>
              <input id="targetHours" name="targetHours" type="number" step="0.5" min={1} max={24} defaultValue={6} className="input" />
            </div>
          </div>
          <p className="text-xs text-slate-500">Si la salida es menor que la entrada, el turno cruza la medianoche (turno nocturno).</p>
        </Form>
      </section>

      <section className="space-y-2">
        {shifts.map((s) => (
          <div key={s.id} className="card">
            <p className="font-semibold">{s.name}</p>
            <p className="text-sm text-slate-600">
              {s.type === "FIXED"
                ? `${minuteToHHMM(s.startMinute)} a ${minuteToHHMM(s.endMinute)} · ${duration(shiftDailyMinutes(toDomainShift(s)))} · tolerancia ${s.toleranceMinutes} min`
                : `Sin horario fijo · meta ${duration(s.dailyTargetMinutes)} por día`}
            </p>
            <p className="text-sm text-slate-500">{s.workDays.map((d) => WEEKDAYS[d]).join(", ")}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

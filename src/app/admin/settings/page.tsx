import { Form } from "@/components/form";
import { requireRole } from "@/server/session";
import { changePassword } from "../../actions/auth";
import { updateSettings } from "../../actions/admin";

export default async function SettingsPage() {
  const { company } = await requireRole("ADMIN");
  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="mb-3 font-semibold">Configuración de la empresa</h2>
        <Form action={updateSettings} className="space-y-3">
          <div>
            <label className="label" htmlFor="name">Nombre</label>
            <input id="name" name="name" defaultValue={company.name} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="timezone">Zona horaria</label>
            <input id="timezone" name="timezone" defaultValue={company.timezone} required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="earlyWindowMinutes">Minutos antes de la entrada en que se puede marcar</label>
            <input id="earlyWindowMinutes" name="earlyWindowMinutes" type="number" min={0} max={240} defaultValue={company.earlyWindowMinutes} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="absenceAfterMinutes">Minutos después del inicio del turno para contar falta</label>
            <input id="absenceAfterMinutes" name="absenceAfterMinutes" type="number" min={1} max={480} defaultValue={company.absenceAfterMinutes} className="input" />
            <p className="mt-1 text-xs text-slate-500">Pasado este tiempo sin marcar entrada, el trabajador queda con falta y solo tú puedes habilitarlo para marcar.</p>
          </div>
          <div>
            <label className="label" htmlFor="daysBaseMode">Días para calcular el valor del minuto</label>
            <select id="daysBaseMode" name="daysBaseMode" defaultValue={company.daysBaseMode} className="input">
              <option value="FIXED_30">Siempre 30 días</option>
              <option value="CALENDAR">Días reales del mes (28, 29, 30 o 31)</option>
              <option value="WORKING_DAYS">Solo días de trabajo del turno</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="overtimeMultiplierPercent">Pago de horas extras (% del valor normal)</label>
            <input id="overtimeMultiplierPercent" name="overtimeMultiplierPercent" type="number" min={100} max={300} defaultValue={company.overtimeMultiplierPercent} className="input" />
          </div>
          <fieldset className="space-y-2">
            <legend className="label">Qué se descuenta</legend>
            {(
              [
                ["deductAbsence", "Faltas (día completo)", company.deductAbsence],
                ["deductLate", "Tardanzas", company.deductLate],
                ["deductEarlyLeave", "Salidas antes de hora", company.deductEarlyLeave],
                ["deductFlexShortfall", "Horas faltantes en turnos sin horario fijo", company.deductFlexShortfall],
              ] as const
            ).map(([name, label, v]) => (
              <label key={name} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name={name} defaultChecked={v} className="h-5 w-5" /> {label}
              </label>
            ))}
          </fieldset>
        </Form>
      </section>

      <section className="card">
        <h2 className="mb-3 font-semibold">Cambiar mi contraseña</h2>
        <Form action={changePassword} submit="Cambiar" className="space-y-3">
          <div>
            <label className="label" htmlFor="current">Contraseña actual</label>
            <input id="current" name="current" type="password" autoComplete="current-password" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="next">Nueva contraseña</label>
            <input id="next" name="next" type="password" autoComplete="new-password" minLength={8} required className="input" />
          </div>
        </Form>
      </section>
    </div>
  );
}

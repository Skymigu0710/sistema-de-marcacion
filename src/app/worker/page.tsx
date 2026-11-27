import { Form } from "@/components/form";
import { dateTimeOf, timeOf } from "@/lib/format";
import { localDateStr } from "@/lib/time";
import { getClockState } from "@/server/clock";
import { prisma } from "@/server/db";
import { requireRole } from "@/server/session";
import { changePassword, logout } from "../actions/auth";
import { clockAction } from "../actions/worker";

export const dynamic = "force-dynamic";

export default async function WorkerPage() {
  const s = await requireRole("WORKER");
  const { company, employee, user } = s;
  if (!employee) return <p className="p-4">Tu cuenta no tiene un perfil de trabajador.</p>;

  const tz = company.timezone;
  const now = new Date();
  const [state, recent] = await Promise.all([
    getClockState(employee, company, now),
    prisma.timeEntry.findMany({
      where: { employeeId: employee.id, companyId: company.id },
      orderBy: { at: "desc" },
      take: 10,
    }),
  ]);

  const canIn = !state.open && state.check?.ok === true;
  let hint = "";
  if (state.open && state.lastEntry) hint = `Entrada marcada a las ${timeOf(state.lastEntry.at, tz)}`;
  else if (state.check && !state.check.ok) {
    hint =
      state.check.code === "TOO_EARLY"
        ? `Podrás marcar desde las ${timeOf(state.check.opensAt, tz)}`
        : state.check.code === "SHIFT_ENDED"
          ? "Tu turno de hoy ya terminó"
          : "Hoy no es día de trabajo para ti";
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md space-y-4 px-4 py-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{company.name}</p>
          <h1 className="text-xl font-bold">Hola, {employee.name.split(" ")[0]}</h1>
          <p className="text-sm text-slate-500">{localDateStr(now, tz)}</p>
        </div>
        <form action={logout}>
          <button className="btn btn-secondary px-3 py-2 text-sm">Salir</button>
        </form>
      </header>

      {s.access === "BLOCKED" && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">La cuenta de la empresa está suspendida.</p>
      )}

      <section className="card text-center">
        <p className="mb-4 min-h-6 text-slate-600">{hint}</p>
        {state.open ? (
          <Form action={clockAction} submit="Marcar salida" submitClassName="btn w-full bg-rose-600 py-8 text-2xl text-white hover:bg-rose-700">
            <input type="hidden" name="kind" value="OUT" />
          </Form>
        ) : (
          <Form
            action={clockAction}
            submit="Marcar entrada"
            submitClassName={`btn w-full py-8 text-2xl ${canIn ? "bg-emerald-600 text-white hover:bg-emerald-700" : "bg-slate-200 text-slate-500"}`}
          >
            <input type="hidden" name="kind" value="IN" />
          </Form>
        )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Mis últimas marcaciones</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-slate-500">Todavía no tienes marcaciones.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map((e) => (
              <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                <span className={e.kind === "IN" ? "font-medium text-emerald-700" : "font-medium text-rose-700"}>
                  {e.kind === "IN" ? "Entrada" : "Salida"}
                </span>
                <span className="text-slate-600">{dateTimeOf(e.at, tz)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card" open={user.mustChangePassword}>
        <summary className="cursor-pointer font-semibold">
          Cambiar contraseña{user.mustChangePassword ? " (recomendado)" : ""}
        </summary>
        <Form action={changePassword} submit="Cambiar" className="mt-3 space-y-3">
          <div>
            <label className="label" htmlFor="current">Contraseña actual</label>
            <input id="current" name="current" type="password" autoComplete="current-password" required className="input" />
          </div>
          <div>
            <label className="label" htmlFor="next">Nueva contraseña</label>
            <input id="next" name="next" type="password" autoComplete="new-password" minLength={8} required className="input" />
          </div>
        </Form>
      </details>
    </main>
  );
}

import { duration, money } from "@/lib/format";
import { localParts } from "@/lib/time";
import { buildReport } from "@/server/report";
import { requireRole } from "@/server/session";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"];

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ year?: string; month?: string }> }) {
  const { company } = await requireRole("ADMIN");
  const sp = await searchParams;
  const nowLocal = localParts(new Date(), company.timezone);
  const year = Number(sp.year) >= 2000 && Number(sp.year) <= 2100 ? Number(sp.year) : nowLocal.year;
  const month = Number(sp.month) >= 1 && Number(sp.month) <= 12 ? Number(sp.month) : nowLocal.month;
  const rows = await buildReport(company, year, month);
  const cur = company.currency;

  const totalDiscount = rows.reduce((a, r) => a + r.summary.discountCents, 0);
  const totalOvertime = rows.reduce((a, r) => a + r.summary.overtimeCents, 0);

  return (
    <div className="space-y-4">
      <section className="card">
        <form className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label" htmlFor="month">Mes</label>
            <select id="month" name="month" defaultValue={month} className="input">
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>{m}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="year">Año</label>
            <input id="year" name="year" type="number" defaultValue={year} className="input w-28" />
          </div>
          <button className="btn btn-secondary">Ver</button>
          <a href={`/admin/report/export?year=${year}&month=${month}`} className="btn btn-primary">Descargar CSV</a>
        </form>
      </section>

      <section className="grid grid-cols-2 gap-3">
        <div className="card">
          <p className="text-sm text-slate-500">Descuentos</p>
          <p className="text-xl font-bold text-red-700">{money(totalDiscount, cur)}</p>
        </div>
        <div className="card">
          <p className="text-sm text-slate-500">Horas extras a pagar</p>
          <p className="text-xl font-bold text-emerald-700">{money(totalOvertime, cur)}</p>
        </div>
      </section>

      <section className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-slate-500">Sin datos para este mes.</p>}
        {rows.map((r) => (
          <article key={r.employeeId} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{r.name}</h3>
                <p className="text-xs text-slate-500">{r.shiftName} · base {r.summary.daysBase} días</p>
              </div>
              <p className="text-sm text-slate-600">Sueldo {money(r.monthlySalaryCents, cur)}</p>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              <div><dt className="text-slate-500">Días trabajados</dt><dd className="font-medium">{r.daysWorked}</dd></div>
              <div><dt className="text-slate-500">Faltas</dt><dd className="font-medium">{r.summary.absentDays}</dd></div>
              <div><dt className="text-slate-500">Tardanzas</dt><dd className="font-medium">{duration(r.summary.lateMinutes)}</dd></div>
              <div><dt className="text-slate-500">Salidas antes</dt><dd className="font-medium">{duration(r.summary.earlyLeaveMinutes)}</dd></div>
              <div><dt className="text-slate-500">Extras aprobadas</dt><dd className="font-medium">{duration(r.summary.approvedOvertimeMinutes)}</dd></div>
              <div><dt className="text-slate-500">Descuento</dt><dd className="font-semibold text-red-700">{money(r.summary.discountCents, cur)}</dd></div>
              <div><dt className="text-slate-500">Pago extras</dt><dd className="font-semibold text-emerald-700">{money(r.summary.overtimeCents, cur)}</dd></div>
              {r.summary.isPartial ? (
                <>
                  <div className="col-span-2">
                    <dt className="text-slate-500">Pago hasta hoy ({r.summary.accruedDays} de {r.summary.daysBase} días)</dt>
                    <dd className="text-lg font-bold">{money(r.summary.payToDateCents, cur)}</dd>
                    <p className="text-xs text-slate-500">
                      Sueldo ganado {money(r.summary.accruedSalaryCents, cur)} - descuentos {money(r.summary.discountCents, cur)} + extras {money(r.summary.overtimeCents, cur)}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-slate-500">Sueldo del mes (si no hay más descuentos)</dt>
                    <dd className="font-medium">{money(r.monthlySalaryCents + r.summary.netAdjustmentCents, cur)}</dd>
                  </div>
                </>
              ) : (
                <div className="col-span-2"><dt className="text-slate-500">Sueldo a pagar</dt><dd className="text-lg font-bold">{money(r.monthlySalaryCents + r.summary.netAdjustmentCents, cur)}</dd></div>
              )}
            </dl>
            {r.pendingOvertimeMinutes > 0 && (
              <p className="mt-2 text-xs text-amber-700">Hay {duration(r.pendingOvertimeMinutes)} de horas extras sin revisar.</p>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}


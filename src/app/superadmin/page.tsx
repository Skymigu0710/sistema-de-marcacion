import { redirect } from "next/navigation";
import { Form } from "@/components/form";
import { money } from "@/lib/format";
import { prisma } from "@/server/db";
import { getSession } from "@/server/session";
import { logout } from "../actions/auth";
import { setSubscription } from "../actions/superadmin";

export const dynamic = "force-dynamic";

export default async function SuperAdminPage() {
  const s = await getSession();
  if (!s || s.user.role !== "SUPERADMIN") redirect("/login");
  const [companies, plans] = await Promise.all([
    prisma.company.findMany({ include: { _count: { select: { employees: true } } }, orderBy: { createdAt: "desc" } }),
    prisma.plan.findMany({ orderBy: { priceCents: "asc" } }),
  ]);

  return (
    <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Empresas ({companies.length})</h1>
        <form action={logout}>
          <button className="btn btn-secondary px-3 py-2 text-sm">Salir</button>
        </form>
      </header>
      {companies.map((c) => (
        <details key={c.id} className="card">
          <summary className="flex cursor-pointer flex-wrap justify-between gap-2">
            <span className="font-semibold">{c.name}</span>
            <span className="text-sm text-slate-600">{c._count.employees} trabajadores · {c.subscriptionStatus}</span>
          </summary>
          <Form action={setSubscription} className="mt-3 grid gap-3 sm:grid-cols-3">
            <input type="hidden" name="companyId" value={c.id} />
            <div>
              <label className="label">Estado</label>
              <select name="status" defaultValue={c.subscriptionStatus} className="input">
                <option value="TRIAL">Prueba</option>
                <option value="ACTIVE">Activa</option>
                <option value="PAST_DUE">Pago vencido</option>
                <option value="CANCELED">Cancelada</option>
              </select>
            </div>
            <div>
              <label className="label">Plan</label>
              <select name="planId" defaultValue={c.planId ?? ""} className="input">
                <option value="">Sin plan</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} · hasta {p.maxEmployees} · {money(p.priceCents)}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Pagado hasta</label>
              <input name="periodEnd" type="date" defaultValue={c.currentPeriodEnd?.toISOString().slice(0, 10) ?? ""} className="input" />
            </div>
          </Form>
        </details>
      ))}
    </main>
  );
}

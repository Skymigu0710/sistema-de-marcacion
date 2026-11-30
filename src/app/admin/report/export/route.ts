import { NextResponse } from "next/server";
import { buildReport } from "@/server/report";
import { getSession } from "@/server/session";

export const dynamic = "force-dynamic";

/** Evita inyección de fórmulas en Excel y escapa comillas. */
function cell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

const soles = (c: number) => (c / 100).toFixed(2);

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.user.role !== "ADMIN" || !s.company) return new NextResponse("No autorizado", { status: 401 });

  const url = new URL(req.url);
  const year = Number(url.searchParams.get("year"));
  const month = Number(url.searchParams.get("month"));
  if (!(year >= 2000 && year <= 2100) || !(month >= 1 && month <= 12)) {
    return new NextResponse("Parámetros inválidos", { status: 400 });
  }

  const rows = await buildReport(s.company, year, month);
  const header = [
    "Trabajador", "Turno", "Sueldo", "Dias trabajados", "Faltas", "Min tardanza", "Min salida antes",
    "Min extras aprobadas", "Descuento", "Pago extras", "Sueldo a pagar", "Pago hasta hoy",
  ];
  const lines = rows.map((r) =>
    [
      r.name, r.shiftName, soles(r.monthlySalaryCents), r.daysWorked, r.summary.absentDays, r.summary.lateMinutes,
      r.summary.earlyLeaveMinutes, r.summary.approvedOvertimeMinutes, soles(r.summary.discountCents),
      soles(r.summary.overtimeCents), soles(r.monthlySalaryCents + r.summary.netAdjustmentCents), soles(r.summary.payToDateCents),
    ].map(cell).join(","),
  );
  const csv = "\uFEFF" + [header.map(cell).join(","), ...lines].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="reporte-${year}-${String(month).padStart(2, "0")}.csv"`,
    },
  });
}

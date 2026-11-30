import "server-only";
import type { Company } from "@prisma/client";
import { absentDates } from "@/domain/schedule";
import { minuteToHHMM, timeOf } from "@/lib/format";
import { daysInMonth, localDateStr, localParts } from "@/lib/time";
import { evaluateEntries, toDomainShift } from "./clock";
import { prisma } from "./db";

export type LogStatus = "ABSENT" | "LATE" | "OPEN" | "OK";

/** Marcación lista para mostrar (solo datos simples, se envía al navegador). */
export type LogEntry = {
  id: string;
  kind: "IN" | "OUT";
  /** Hora local "HH:mm". */
  time: string;
  /** La hora cae en el día siguiente al del turno (turno nocturno). */
  nextDay: boolean;
  manual: boolean;
  /** Motivo escrito por el admin en correcciones manuales. */
  note: string | null;
};

export type LogRow = {
  employeeId: string;
  employeeName: string;
  shiftName: string;
  /** Inicio y fin del turno en "HH:mm" (vacío en turnos flexibles). */
  shiftRange: string;
  date: string;
  entries: LogEntry[];
  clockIn: string | null;
  clockOut: string | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  status: LogStatus;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** Interpreta "YYYY-MM"; si no es válido usa el mes actual de la empresa. */
export function resolveMonth(param: string | undefined, tz: string, now = new Date()) {
  const m = /^(\d{4})-(\d{2})$/.exec(param ?? "");
  const cur = localParts(now, tz);
  let year = cur.year;
  let month = cur.month;
  if (m && Number(m[1]) >= 2000 && Number(m[1]) <= 2100 && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    year = Number(m[1]);
    month = Number(m[2]);
  }
  return {
    key: `${year}-${pad(month)}`,
    from: `${year}-${pad(month)}-01`,
    to: `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`,
  };
}

/**
 * Registro día por día entre `from` y `to` (fechas locales de la empresa), con entrada, salida,
 * tardanza y faltas. Siempre filtrado por la empresa; `employeeId` limita a un trabajador.
 */
export async function buildAttendanceLog(
  company: Company,
  from: string,
  to: string,
  employeeId?: string,
  now = new Date(),
): Promise<LogRow[]> {
  const [employees, entries] = await Promise.all([
    prisma.employee.findMany({
      where: { companyId: company.id, ...(employeeId ? { id: employeeId } : {}) },
      include: { shift: true },
    }),
    prisma.timeEntry.findMany({
      where: { companyId: company.id, workDate: { gte: from, lte: to }, ...(employeeId ? { employeeId } : {}) },
    }),
  ]);
  const today = localDateStr(now, company.timezone);
  const rows: LogRow[] = [];

  for (const emp of employees) {
    const shift = toDomainShift(emp.shift);
    const shiftRange = shift.type === "FIXED" ? `${minuteToHHMM(shift.startMinute)} a ${minuteToHHMM(shift.endMinute)}` : "";
    const mine = entries.filter((e) => e.employeeId === emp.id);
    const byDate = new Map<string, typeof mine>();
    for (const e of mine) byDate.set(e.workDate, [...(byDate.get(e.workDate) ?? []), e]);

    for (const [date, list] of byDate) {
      const sorted = [...list].sort((a, b) => a.at.getTime() - b.at.getTime());
      const first = sorted.find((e) => e.kind === "IN");
      const lastOut = first ? [...sorted].reverse().find((e) => e.kind === "OUT" && e.at > first.at) : undefined;
      const day = evaluateEntries(shift, company.timezone, date, list);
      rows.push({
        employeeId: emp.id,
        employeeName: emp.name,
        shiftName: emp.shift.name,
        shiftRange,
        date,
        entries: sorted.map((e) => ({
          id: e.id,
          kind: e.kind,
          time: timeOf(e.at, company.timezone),
          nextDay: localDateStr(e.at, company.timezone) !== date,
          manual: e.source === "ADMIN",
          note: e.note,
        })),
        clockIn: first ? timeOf(first.at, company.timezone) : null,
        clockOut: lastOut ? timeOf(lastOut.at, company.timezone) : null,
        workedMinutes: day?.workedMinutes ?? 0,
        lateMinutes: day?.lateMinutes ?? 0,
        earlyLeaveMinutes: day?.earlyLeaveMinutes ?? 0,
        status: !first ? "OK" : (day?.lateMinutes ?? 0) > 0 ? "LATE" : lastOut ? "OK" : "OPEN",
      });
    }

    if (emp.active) {
      const absent = absentDates({
        shift,
        tz: company.timezone,
        from,
        to: to < today ? to : today,
        now,
        afterMinutes: company.absenceAfterMinutes,
        since: emp.createdAt,
        workedDates: mine.filter((e) => e.kind === "IN").map((e) => e.workDate),
      });
      for (const date of absent) {
        rows.push({
          employeeId: emp.id,
          employeeName: emp.name,
          shiftName: emp.shift.name,
          shiftRange,
          date,
          entries: [],
          clockIn: null,
          clockOut: null,
          workedMinutes: 0,
          lateMinutes: 0,
          earlyLeaveMinutes: 0,
          status: "ABSENT",
        });
      }
    }
  }

  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.employeeName.localeCompare(b.employeeName));
}

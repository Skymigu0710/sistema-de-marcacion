import "server-only";
import type { Company, Employee, Shift as DbShift, TimeEntry } from "@prisma/client";
import { canClockIn, evaluateDay, type DayResult, type Shift } from "@/domain/schedule";
import { addDays, localDateStr } from "@/lib/time";
import { prisma } from "./db";
import { UserError } from "./session";

export function toDomainShift(s: DbShift): Shift {
  return {
    type: s.type,
    workDays: s.workDays,
    startMinute: s.startMinute,
    endMinute: s.endMinute,
    dailyTargetMinutes: s.dailyTargetMinutes,
    toleranceMinutes: s.toleranceMinutes,
  };
}

/** Fechas de turno cercanas a hoy (ayer, hoy, mañana) que ya tienen una entrada. */
async function workedDatesAround(
  db: Pick<typeof prisma, "timeEntry">,
  employee: Employee,
  company: Company,
  now: Date,
): Promise<string[]> {
  const today = localDateStr(now, company.timezone);
  const rows = await db.timeEntry.findMany({
    where: {
      employeeId: employee.id,
      companyId: company.id,
      kind: "IN",
      workDate: { in: [addDays(today, -1), today, addDays(today, 1)] },
    },
    select: { workDate: true },
  });
  return rows.map((r) => r.workDate);
}

/** Evalúa un día usando la primera entrada y la última salida. */
export function evaluateEntries(shift: Shift, tz: string, workDate: string, entries: TimeEntry[]): DayResult | null {
  const sorted = [...entries].sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = sorted.find((e) => e.kind === "IN");
  if (!first) return null;
  const lastOut = [...sorted].reverse().find((e) => e.kind === "OUT" && e.at > first.at);
  return evaluateDay({ shift, tz, workDate, clockIn: first.at, clockOut: lastOut?.at ?? null });
}

export type ClockState = {
  open: boolean;
  lastEntry: TimeEntry | null;
  check: ReturnType<typeof canClockIn> | null;
};

export async function getClockState(employee: Employee, company: Company, now = new Date()): Promise<ClockState> {
  const [lastEntry, shift] = await Promise.all([
    prisma.timeEntry.findFirst({ where: { employeeId: employee.id, companyId: company.id }, orderBy: { at: "desc" } }),
    prisma.shift.findFirstOrThrow({ where: { id: employee.shiftId, companyId: company.id } }),
  ]);
  const open = lastEntry?.kind === "IN";
  if (open) return { open, lastEntry, check: null };
  const permission = await prisma.earlyClockPermission.findUnique({
    where: { employeeId_date: { employeeId: employee.id, date: localDateStr(now, company.timezone) } },
  });
  const check = canClockIn({
    now,
    shift: toDomainShift(shift),
    tz: company.timezone,
    windowMinutes: company.earlyWindowMinutes,
    hasPermissionToday: Boolean(permission),
    absenceAfterMinutes: company.absenceAfterMinutes,
    workedDates: await workedDatesAround(prisma, employee, company, now),
  });
  return { open, lastEntry, check };
}

export async function clockIn(employee: Employee, company: Company, now = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employee.id}))`;
    const last = await tx.timeEntry.findFirst({
      where: { employeeId: employee.id, companyId: company.id },
      orderBy: { at: "desc" },
    });
    if (last?.kind === "IN") throw new UserError("Ya tienes una entrada abierta. Marca tu salida primero.");

    const shift = await tx.shift.findFirstOrThrow({ where: { id: employee.shiftId, companyId: company.id } });
    const permission = await tx.earlyClockPermission.findUnique({
      where: { employeeId_date: { employeeId: employee.id, date: localDateStr(now, company.timezone) } },
    });
    const check = canClockIn({
      now,
      shift: toDomainShift(shift),
      tz: company.timezone,
      windowMinutes: company.earlyWindowMinutes,
      hasPermissionToday: Boolean(permission),
      absenceAfterMinutes: company.absenceAfterMinutes,
      workedDates: await workedDatesAround(tx, employee, company, now),
    });
    if (!check.ok) throw new UserError(clockInErrorMessage(check, company.timezone));

    await tx.timeEntry.create({
      data: { companyId: company.id, employeeId: employee.id, kind: "IN", at: now, workDate: check.workDate },
    });
  });
}

export async function clockOut(employee: Employee, company: Company, now = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employee.id}))`;
    const last = await tx.timeEntry.findFirst({
      where: { employeeId: employee.id, companyId: company.id },
      orderBy: { at: "desc" },
    });
    if (!last || last.kind !== "IN") throw new UserError("No tienes una entrada abierta.");

    await tx.timeEntry.create({
      data: { companyId: company.id, employeeId: employee.id, kind: "OUT", at: now, workDate: last.workDate },
    });
    await syncDetectedOvertime(tx, employee, company, last.workDate);
  });
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Recalcula las horas extras detectadas de un día. No toca las ya aprobadas o rechazadas. */
export async function syncDetectedOvertime(tx: Tx, employee: Employee, company: Company, workDate: string): Promise<void> {
  const [shift, entries] = await Promise.all([
    tx.shift.findFirstOrThrow({ where: { id: employee.shiftId, companyId: company.id } }),
    tx.timeEntry.findMany({ where: { employeeId: employee.id, companyId: company.id, workDate } }),
  ]);
  const day = evaluateEntries(toDomainShift(shift), company.timezone, workDate, entries);
  const minutes = day?.overtimeMinutes ?? 0;
  const existing = await tx.overtimeRecord.findFirst({
    where: { employeeId: employee.id, companyId: company.id, date: workDate, origin: "DETECTED" },
  });
  if (existing) {
    if (existing.status === "PENDING") {
      if (minutes > 0) await tx.overtimeRecord.update({ where: { id: existing.id }, data: { minutes } });
      else await tx.overtimeRecord.delete({ where: { id: existing.id } });
    }
  } else if (minutes > 0) {
    await tx.overtimeRecord.create({
      data: { companyId: company.id, employeeId: employee.id, date: workDate, minutes, origin: "DETECTED" },
    });
  }
}

function clockInErrorMessage(c: Exclude<ReturnType<typeof canClockIn>, { ok: true }>, tz: string): string {
  switch (c.code) {
    case "TOO_EARLY": {
      const hhmm = new Intl.DateTimeFormat("es-PE", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(
        c.opensAt,
      );
      return `Aún no puedes marcar. Podrás hacerlo desde las ${hhmm}.`;
    }
    case "SHIFT_ENDED":
      return "Tu turno de hoy ya terminó. Consulta con tu administrador.";
    case "ABSENT":
      return "Pasó la hora límite y se registró tu falta. Pide a tu administrador que te habilite para marcar.";
    case "NOT_WORKDAY":
      return "Hoy no es un día de trabajo para ti. Consulta con tu administrador.";
  }
}

export { clockInErrorMessage };


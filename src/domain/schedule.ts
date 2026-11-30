import { addDays, localDateStr, minutesBetween, weekdayOf, zonedToUtc } from "@/lib/time";

export type ShiftType = "FIXED" | "FLEXIBLE";

export type Shift = {
  type: ShiftType;
  /** Días laborables: 0 = domingo ... 6 = sábado. */
  workDays: number[];
  /** Minuto del día de inicio (0-1439). Solo turnos fijos. */
  startMinute: number;
  /** Minuto del día de fin (0-1439). Si es menor o igual al inicio, el turno cruza la medianoche. */
  endMinute: number;
  /** Meta diaria en minutos. Solo turnos flexibles. */
  dailyTargetMinutes: number;
  toleranceMinutes: number;
};

export type Occurrence = { date: string; start: Date; end: Date };

/** Minutos que dura un turno por día (fijo: fin - inicio; flexible: la meta diaria). */
export function shiftDailyMinutes(s: Shift): number {
  if (s.type === "FLEXIBLE") return s.dailyTargetMinutes;
  const d = s.endMinute - s.startMinute;
  return d > 0 ? d : d + 1440;
}

/** Instancia concreta de un turno fijo para una fecha local, o null si no es día laborable. */
export function occurrenceFor(shift: Shift, date: string, tz: string): Occurrence | null {
  if (shift.type !== "FIXED") return null;
  if (!shift.workDays.includes(weekdayOf(date))) return null;
  const start = zonedToUtc(date, shift.startMinute, tz);
  const end = zonedToUtc(date, shift.startMinute + shiftDailyMinutes(shift), tz);
  return { date, start, end };
}

export type ClockInCheck =
  | { ok: true; workDate: string }
  | { ok: false; code: "TOO_EARLY"; opensAt: Date }
  | { ok: false; code: "NOT_WORKDAY" | "SHIFT_ENDED" | "ABSENT" };

export type ClockInInput = {
  now: Date;
  shift: Shift;
  tz: string;
  /** Minutos antes del inicio en que se permite marcar. */
  windowMinutes: number;
  /** El admin asignó un permiso para la fecha local actual. */
  hasPermissionToday: boolean;
  /** Pasados estos minutos desde el inicio del turno sin entrada, el día cuenta como falta y solo el admin puede habilitar la marcación. */
  absenceAfterMinutes?: number;
  /** Fechas de turno (YYYY-MM-DD) que ya tienen una entrada. */
  workedDates?: string[];
};

/** Decide si el trabajador puede marcar entrada ahora. */
export function canClockIn(i: ClockInInput): ClockInCheck {
  const today = localDateStr(i.now, i.tz);

  if (i.shift.type === "FLEXIBLE") {
    if (i.hasPermissionToday || i.shift.workDays.includes(weekdayOf(today))) {
      return { ok: true, workDate: today };
    }
    return { ok: false, code: "NOT_WORKDAY" };
  }

  const occs = [addDays(today, -1), today, addDays(today, 1)]
    .map((d) => occurrenceFor(i.shift, d, i.tz))
    .filter((o): o is Occurrence => o !== null);
  const windowMs = i.windowMinutes * 60000;

  const current = occs.find(
    (o) => i.now.getTime() >= o.start.getTime() - windowMs && i.now.getTime() <= o.end.getTime(),
  );
  if (current) {
    const absent =
      i.absenceAfterMinutes !== undefined &&
      !i.hasPermissionToday &&
      !(i.workedDates ?? []).includes(current.date) &&
      i.now.getTime() > current.start.getTime() + i.absenceAfterMinutes * 60000;
    if (absent) return { ok: false, code: "ABSENT" };
    return { ok: true, workDate: current.date };
  }

  if (i.hasPermissionToday) {
    // Con permiso se asocia al turno más cercano que aún no terminó, o al día de hoy.
    const pending = occs
      .filter((o) => o.end.getTime() >= i.now.getTime())
      .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
    return { ok: true, workDate: pending?.date ?? today };
  }

  const upcoming = occs
    .filter((o) => o.start.getTime() - windowMs > i.now.getTime())
    .sort((a, b) => a.start.getTime() - b.start.getTime())[0];
  if (upcoming) {
    return { ok: false, code: "TOO_EARLY", opensAt: new Date(upcoming.start.getTime() - windowMs) };
  }
  return { ok: false, code: occs.length > 0 ? "SHIFT_ENDED" : "NOT_WORKDAY" };
}

export type DayResult = {
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  /** Minutos fuera del turno o sobre la meta (candidatos a hora extra, requieren aprobación). */
  overtimeMinutes: number;
  /** Solo turnos flexibles: minutos que faltaron para llegar a la meta. */
  shortfallMinutes: number;
};

/** Evalúa un día de trabajo a partir de la entrada y (opcional) la salida. */
export function evaluateDay(args: {
  shift: Shift;
  tz: string;
  workDate: string;
  clockIn: Date;
  clockOut: Date | null;
}): DayResult {
  const { shift, tz, workDate, clockIn, clockOut } = args;
  const result: DayResult = {
    workedMinutes: clockOut ? Math.max(0, minutesBetween(clockIn, clockOut)) : 0,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 0,
    shortfallMinutes: 0,
  };

  if (shift.type === "FLEXIBLE") {
    if (clockOut) {
      const target = shift.dailyTargetMinutes;
      result.overtimeMinutes = Math.max(0, result.workedMinutes - target);
      result.shortfallMinutes = Math.max(0, target - result.workedMinutes);
    }
    return result;
  }

  const occ = occurrenceFor(shift, workDate, tz);
  if (!occ) {
    // Día no laborable trabajado con permiso: todo es candidato a hora extra.
    result.overtimeMinutes = result.workedMinutes;
    return result;
  }

  const graceEnd = occ.start.getTime() + shift.toleranceMinutes * 60000;
  if (clockIn.getTime() > graceEnd) {
    result.lateMinutes = Math.floor((clockIn.getTime() - graceEnd) / 60000);
  }
  if (clockOut) {
    result.earlyLeaveMinutes = Math.max(0, minutesBetween(clockOut, occ.end));
    result.overtimeMinutes = Math.max(0, minutesBetween(occ.end, clockOut));
  }
  return result;
}

/**
 * Fechas de turno fijo (entre `from` y `to`, inclusive) que cuentan como falta: ya pasaron
 * `afterMinutes` desde el inicio, no tienen ninguna entrada y el turno empezó después de `since`
 * (para no marcar falta antes de que el trabajador existiera en el sistema).
 */
export function absentDates(args: {
  shift: Shift;
  tz: string;
  from: string;
  to: string;
  now: Date;
  afterMinutes: number;
  since: Date;
  workedDates: Iterable<string>;
}): string[] {
  const worked = new Set(args.workedDates);
  const out: string[] = [];
  for (let d = args.from; d <= args.to; d = addDays(d, 1)) {
    const occ = occurrenceFor(args.shift, d, args.tz);
    if (!occ || worked.has(d)) continue;
    if (occ.start.getTime() < args.since.getTime()) continue;
    if (args.now.getTime() > occ.start.getTime() + args.afterMinutes * 60000) out.push(d);
  }
  return out;
}

import { daysInMonth } from "@/lib/time";
import { shiftDailyMinutes, type DayResult, type Shift } from "./schedule";

export type DaysBaseMode = "FIXED_30" | "CALENDAR" | "WORKING_DAYS";

/** Cuenta cuántos días del mes caen en los días laborables indicados. */
function countWorkDays(year: number, month: number, workDays: number[], upToDay?: number): number {
  const total = Math.min(daysInMonth(year, month), upToDay ?? Infinity);
  let n = 0;
  for (let d = 1; d <= total; d++) {
    if (workDays.includes(new Date(Date.UTC(year, month - 1, d)).getUTCDay())) n++;
  }
  return n;
}

/** Días base para dividir el sueldo mensual. `month` va de 1 a 12. */
export function daysBase(mode: DaysBaseMode, year: number, month: number, workDays: number[]): number {
  switch (mode) {
    case "FIXED_30":
      return 30;
    case "CALENDAR":
      return daysInMonth(year, month);
    case "WORKING_DAYS":
      return Math.max(1, countWorkDays(year, month, workDays));
  }
}

/**
 * Días del sueldo ya devengados hasta `upToDay` (día del mes, inclusive), en la misma unidad que `daysBase`.
 * Si el mes ya terminó (o `upToDay` es null) devuelve la base completa, es decir, el sueldo entero.
 */
export function accruedDays(
  mode: DaysBaseMode,
  year: number,
  month: number,
  workDays: number[],
  upToDay: number | null,
): number {
  const base = daysBase(mode, year, month, workDays);
  const total = daysInMonth(year, month);
  if (upToDay === null || upToDay >= total) return base;
  const elapsed = Math.max(0, upToDay);
  switch (mode) {
    case "FIXED_30":
      return Math.min(elapsed, base);
    case "CALENDAR":
      return elapsed;
    case "WORKING_DAYS":
      return countWorkDays(year, month, workDays, elapsed);
  }
}

/**
 * Monto en céntimos de `minutes` minutos, según el sueldo mensual.
 * valor por minuto = sueldo / (díasBase × minutosPorDía). Se redondea una sola vez al final.
 * `multiplierPercent` = 100 para valor normal, 125 para recargo del 25 %, etc.
 */
export function amountForMinutes(args: {
  monthlySalaryCents: number;
  minutes: number;
  daysBase: number;
  dailyMinutes: number;
  multiplierPercent?: number;
}): number {
  const { monthlySalaryCents, minutes, daysBase: base, dailyMinutes } = args;
  const pct = args.multiplierPercent ?? 100;
  if (minutes <= 0 || base <= 0 || dailyMinutes <= 0) return 0;
  return Math.round((monthlySalaryCents * minutes * pct) / (base * dailyMinutes * 100));
}

export type PayrollConfig = {
  daysBaseMode: DaysBaseMode;
  deductLate: boolean;
  deductEarlyLeave: boolean;
  deductFlexShortfall: boolean;
  /** Descuenta el día completo por cada falta. Opcional para no romper llamadas anteriores. */
  deductAbsence?: boolean;
  overtimeMultiplierPercent: number;
};

export type EmployeeSummary = {
  lateMinutes: number;
  earlyLeaveMinutes: number;
  shortfallMinutes: number;
  absentDays: number;
  approvedOvertimeMinutes: number;
  daysBase: number;
  discountCents: number;
  overtimeCents: number;
  netAdjustmentCents: number;
  /** Días del sueldo devengados hasta la fecha de corte (igual a `daysBase` si el mes está completo). */
  accruedDays: number;
  /** Sueldo ganado hasta la fecha de corte, antes de descuentos y extras. */
  accruedSalaryCents: number;
  /** Pago hasta la fecha de corte: sueldo devengado - descuentos + horas extras aprobadas. */
  payToDateCents: number;
  /** El corte cae antes del fin de mes. */
  isPartial: boolean;
};

/** Resumen del periodo de un trabajador. `year` y `month` (1-12) definen los días base. */
export function summarizeEmployee(args: {
  shift: Shift;
  monthlySalaryCents: number;
  days: DayResult[];
  /** Días de turno sin ninguna marcación pasada la hora límite. */
  absentDays?: number;
  approvedOvertimeMinutes: number;
  config: PayrollConfig;
  year: number;
  month: number;
  /** Día del mes hasta el cual se calcula el pago (inclusive). null = mes completo. */
  upToDay?: number | null;
}): EmployeeSummary {
  const { shift, monthlySalaryCents, days, config } = args;
  const base = daysBase(config.daysBaseMode, args.year, args.month, shift.workDays);
  const dailyMinutes = shiftDailyMinutes(shift);
  const accrued = accruedDays(config.daysBaseMode, args.year, args.month, shift.workDays, args.upToDay ?? null);
  const accruedSalaryCents = Math.round((monthlySalaryCents * accrued) / base);

  const sum = (f: (d: DayResult) => number) => days.reduce((a, d) => a + f(d), 0);
  const lateMinutes = sum((d) => d.lateMinutes);
  const earlyLeaveMinutes = sum((d) => d.earlyLeaveMinutes);
  const shortfallMinutes = sum((d) => d.shortfallMinutes);

  const absentDays = args.absentDays ?? 0;
  const discountMinutes =
    (config.deductAbsence ? absentDays * dailyMinutes : 0) +
    (config.deductLate ? lateMinutes : 0) +
    (config.deductEarlyLeave ? earlyLeaveMinutes : 0) +
    (config.deductFlexShortfall ? shortfallMinutes : 0);

  const discountCents = amountForMinutes({ monthlySalaryCents, minutes: discountMinutes, daysBase: base, dailyMinutes });
  const overtimeCents = amountForMinutes({
    monthlySalaryCents,
    minutes: args.approvedOvertimeMinutes,
    daysBase: base,
    dailyMinutes,
    multiplierPercent: config.overtimeMultiplierPercent,
  });

  return {
    lateMinutes,
    earlyLeaveMinutes,
    shortfallMinutes,
    absentDays,
    approvedOvertimeMinutes: args.approvedOvertimeMinutes,
    daysBase: base,
    discountCents,
    overtimeCents,
    netAdjustmentCents: overtimeCents - discountCents,
    accruedDays: accrued,
    accruedSalaryCents,
    payToDateCents: accruedSalaryCents - discountCents + overtimeCents,
    isPartial: accrued < base,
  };
}

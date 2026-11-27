import { daysInMonth } from "@/lib/time";
import { shiftDailyMinutes, type DayResult, type Shift } from "./schedule";

export type DaysBaseMode = "FIXED_30" | "CALENDAR" | "WORKING_DAYS";

/** Cuenta cuántos días del mes caen en los días laborables indicados. */
function countWorkDays(year: number, month: number, workDays: number[]): number {
  const total = daysInMonth(year, month);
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
  overtimeMultiplierPercent: number;
};

export type EmployeeSummary = {
  lateMinutes: number;
  earlyLeaveMinutes: number;
  shortfallMinutes: number;
  approvedOvertimeMinutes: number;
  daysBase: number;
  discountCents: number;
  overtimeCents: number;
  netAdjustmentCents: number;
};

/** Resumen del periodo de un trabajador. `year` y `month` (1-12) definen los días base. */
export function summarizeEmployee(args: {
  shift: Shift;
  monthlySalaryCents: number;
  days: DayResult[];
  approvedOvertimeMinutes: number;
  config: PayrollConfig;
  year: number;
  month: number;
}): EmployeeSummary {
  const { shift, monthlySalaryCents, days, config } = args;
  const base = daysBase(config.daysBaseMode, args.year, args.month, shift.workDays);
  const dailyMinutes = shiftDailyMinutes(shift);

  const sum = (f: (d: DayResult) => number) => days.reduce((a, d) => a + f(d), 0);
  const lateMinutes = sum((d) => d.lateMinutes);
  const earlyLeaveMinutes = sum((d) => d.earlyLeaveMinutes);
  const shortfallMinutes = sum((d) => d.shortfallMinutes);

  const discountMinutes =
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
    approvedOvertimeMinutes: args.approvedOvertimeMinutes,
    daysBase: base,
    discountCents,
    overtimeCents,
    netAdjustmentCents: overtimeCents - discountCents,
  };
}

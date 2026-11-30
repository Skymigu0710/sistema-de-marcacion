import { describe, expect, it } from "vitest";
import { accruedDays, amountForMinutes, daysBase, summarizeEmployee, type PayrollConfig } from "./payroll";
import { absentDates, canClockIn, evaluateDay, shiftDailyMinutes, type Shift } from "./schedule";
import { accessLevel } from "./subscription";
import { zonedToUtc } from "@/lib/time";

const TZ = "America/Lima"; // UTC-5, sin horario de verano
const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return zonedToUtc(date, h! * 60 + m!, TZ);
};

const mondayToFriday = [1, 2, 3, 4, 5];
const day8: Shift = {
  type: "FIXED", workDays: mondayToFriday, startMinute: 8 * 60, endMinute: 16 * 60,
  dailyTargetMinutes: 0, toleranceMinutes: 5,
};
const night12: Shift = { ...day8, startMinute: 19 * 60, endMinute: 7 * 60, workDays: [1, 2, 3, 4, 5, 6, 0] };
const flex: Shift = {
  type: "FLEXIBLE", workDays: mondayToFriday, startMinute: 0, endMinute: 0,
  dailyTargetMinutes: 360, toleranceMinutes: 0,
};

// 2025-03-03 es lunes, 2025-03-08 es sábado
describe("zonedToUtc", () => {
  it("convierte hora de Lima a UTC", () => {
    expect(at("2025-03-03", "08:00").toISOString()).toBe("2025-03-03T13:00:00.000Z");
  });
});

describe("shiftDailyMinutes", () => {
  it("calcula 8 h, 12 h nocturno y meta flexible", () => {
    expect(shiftDailyMinutes(day8)).toBe(480);
    expect(shiftDailyMinutes(night12)).toBe(720);
    expect(shiftDailyMinutes(flex)).toBe(360);
  });
});

describe("canClockIn", () => {
  const base = { shift: day8, tz: TZ, windowMinutes: 10, hasPermissionToday: false };

  it("bloquea antes de la ventana y indica cuándo abre", () => {
    const r = canClockIn({ ...base, now: at("2025-03-03", "07:30") });
    expect(r.ok).toBe(false);
    if (!r.ok && r.code === "TOO_EARLY") expect(r.opensAt.toISOString()).toBe(at("2025-03-03", "07:50").toISOString());
    else throw new Error("se esperaba TOO_EARLY");
  });

  it("permite dentro de la ventana", () => {
    expect(canClockIn({ ...base, now: at("2025-03-03", "07:50") })).toEqual({ ok: true, workDate: "2025-03-03" });
  });

  it("permite antes del horario con permiso del admin", () => {
    expect(canClockIn({ ...base, hasPermissionToday: true, now: at("2025-03-03", "06:00") })).toEqual({
      ok: true,
      workDate: "2025-03-03",
    });
  });

  it("bloquea en día no laborable sin permiso", () => {
    const r = canClockIn({ ...base, now: at("2025-03-08", "09:00") });
    expect(r.ok).toBe(false);
  });

  it("bloquea después de terminado el turno", () => {
    const r = canClockIn({ ...base, now: at("2025-03-03", "17:00"), shift: { ...day8, workDays: [1] } });
    expect(r).toEqual({ ok: false, code: "SHIFT_ENDED" });
  });

  it("turno nocturno: a las 02:00 sigue siendo el turno de la noche anterior", () => {
    const r = canClockIn({ ...base, shift: night12, now: at("2025-03-04", "02:00") });
    expect(r).toEqual({ ok: true, workDate: "2025-03-03" });
  });

  it("turno flexible puede marcar a cualquier hora en día laborable", () => {
    expect(canClockIn({ ...base, shift: flex, now: at("2025-03-03", "03:00") }).ok).toBe(true);
    expect(canClockIn({ ...base, shift: flex, now: at("2025-03-08", "10:00") }).ok).toBe(false);
  });
});

describe("evaluateDay", () => {
  const ev = (shift: Shift, date: string, i: string, o: string | null, outDate = date) =>
    evaluateDay({ shift, tz: TZ, workDate: date, clockIn: at(date, i), clockOut: o ? at(outDate, o) : null });

  it("dentro de la tolerancia no hay tardanza", () => {
    expect(ev(day8, "2025-03-03", "08:05", "16:00").lateMinutes).toBe(0);
  });

  it("tardanza se cuenta después de la tolerancia", () => {
    expect(ev(day8, "2025-03-03", "08:20", "16:00").lateMinutes).toBe(15);
  });

  it("salida anticipada y horas extras", () => {
    expect(ev(day8, "2025-03-03", "08:00", "15:30").earlyLeaveMinutes).toBe(30);
    expect(ev(day8, "2025-03-03", "08:00", "17:15").overtimeMinutes).toBe(75);
  });

  it("turno nocturno cruza la medianoche", () => {
    const r = ev(night12, "2025-03-03", "19:00", "07:00", "2025-03-04");
    expect(r).toMatchObject({ lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0, workedMinutes: 720 });
  });

  it("flexible: faltante y extras respecto a la meta", () => {
    expect(ev(flex, "2025-03-03", "09:00", "14:00")).toMatchObject({ shortfallMinutes: 60, overtimeMinutes: 0 });
    expect(ev(flex, "2025-03-03", "09:00", "16:30")).toMatchObject({ shortfallMinutes: 0, overtimeMinutes: 90 });
  });

  it("sin salida registrada no calcula salida anticipada", () => {
    expect(ev(day8, "2025-03-03", "08:30", null)).toMatchObject({ lateMinutes: 25, earlyLeaveMinutes: 0 });
  });
});

describe("daysBase", () => {
  it("30 fijo, calendario y días laborables", () => {
    expect(daysBase("FIXED_30", 2025, 2, mondayToFriday)).toBe(30);
    expect(daysBase("CALENDAR", 2025, 2, mondayToFriday)).toBe(28);
    expect(daysBase("CALENDAR", 2025, 3, mondayToFriday)).toBe(31);
    expect(daysBase("WORKING_DAYS", 2025, 3, mondayToFriday)).toBe(21);
  });
});

describe("dinero", () => {
  it("sueldo S/ 1500 (150000 céntimos), 30 días, 8 h: 60 min descuentan S/ 6.25", () => {
    // 150000 * 60 / (30 * 480) = 625 céntimos
    expect(amountForMinutes({ monthlySalaryCents: 150000, minutes: 60, daysBase: 30, dailyMinutes: 480 })).toBe(625);
  });

  it("horas extras con recargo 25 %", () => {
    expect(
      amountForMinutes({ monthlySalaryCents: 150000, minutes: 60, daysBase: 30, dailyMinutes: 480, multiplierPercent: 125 }),
    ).toBe(781);
  });

  it("minutos o parámetros inválidos dan 0", () => {
    expect(amountForMinutes({ monthlySalaryCents: 1000, minutes: 0, daysBase: 30, dailyMinutes: 480 })).toBe(0);
    expect(amountForMinutes({ monthlySalaryCents: 1000, minutes: 5, daysBase: 0, dailyMinutes: 480 })).toBe(0);
  });
});

describe("summarizeEmployee", () => {
  const config: PayrollConfig = {
    daysBaseMode: "FIXED_30", deductLate: true, deductEarlyLeave: true,
    deductFlexShortfall: false, overtimeMultiplierPercent: 125,
  };
  const days = [
    { workedMinutes: 450, lateMinutes: 30, earlyLeaveMinutes: 0, overtimeMinutes: 0, shortfallMinutes: 0 },
    { workedMinutes: 450, lateMinutes: 0, earlyLeaveMinutes: 30, overtimeMinutes: 0, shortfallMinutes: 0 },
  ];

  it("descuenta tardanza y salida anticipada y suma extras aprobadas", () => {
    const r = summarizeEmployee({
      shift: day8, monthlySalaryCents: 150000, days, approvedOvertimeMinutes: 60, config, year: 2025, month: 3,
    });
    expect(r.lateMinutes).toBe(30);
    expect(r.earlyLeaveMinutes).toBe(30);
    expect(r.discountCents).toBe(625);
    expect(r.overtimeCents).toBe(781);
    expect(r.netAdjustmentCents).toBe(156);
  });

  it("respeta los conceptos desactivados", () => {
    const r = summarizeEmployee({
      shift: day8, monthlySalaryCents: 150000, days, approvedOvertimeMinutes: 0,
      config: { ...config, deductLate: false, deductEarlyLeave: false }, year: 2025, month: 3,
    });
    expect(r.discountCents).toBe(0);
  });
});

describe("accessLevel", () => {
  const now = new Date("2025-03-10T00:00:00Z");
  it("prueba vigente y vencida", () => {
    expect(accessLevel({ status: "TRIAL", trialEndsAt: new Date("2025-03-20"), currentPeriodEnd: null }, now)).toBe("FULL");
    expect(accessLevel({ status: "TRIAL", trialEndsAt: new Date("2025-03-01"), currentPeriodEnd: null }, now)).toBe("READ_ONLY");
  });
  it("pago vencido con y sin periodo de gracia", () => {
    expect(accessLevel({ status: "PAST_DUE", trialEndsAt: null, currentPeriodEnd: new Date("2025-03-05") }, now)).toBe("FULL");
    expect(accessLevel({ status: "PAST_DUE", trialEndsAt: null, currentPeriodEnd: new Date("2025-02-20") }, now)).toBe("READ_ONLY");
  });
  it("activa sin fecha no vence; activa con fecha vencida pasa a solo lectura tras la gracia", () => {
    expect(accessLevel({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: null }, now)).toBe("FULL");
    expect(accessLevel({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: new Date("2025-03-05") }, now)).toBe("FULL");
    expect(accessLevel({ status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: new Date("2025-02-20") }, now)).toBe("READ_ONLY");
  });
  it("cancelada bloquea", () => {
    expect(accessLevel({ status: "CANCELED", trialEndsAt: null, currentPeriodEnd: null }, now)).toBe("BLOCKED");
  });
});



describe("faltas", () => {
  const abs = { shift: day8, tz: TZ, windowMinutes: 10, hasPermissionToday: false, absenceAfterMinutes: 60, workedDates: [] as string[] };

  it("hasta 60 min despues del inicio aun puede marcar (con tardanza)", () => {
    expect(canClockIn({ ...abs, now: at("2025-03-03", "09:00") }).ok).toBe(true);
  });
  it("pasada la hora limite sin entrada queda con falta y no puede marcar", () => {
    expect(canClockIn({ ...abs, now: at("2025-03-03", "09:01") })).toEqual({ ok: false, code: "ABSENT" });
  });
  it("el admin lo habilita con permiso y puede marcar", () => {
    expect(canClockIn({ ...abs, hasPermissionToday: true, now: at("2025-03-03", "10:30") })).toEqual({ ok: true, workDate: "2025-03-03" });
  });
  it("quien ya marco entrada ese dia no queda bloqueado", () => {
    expect(canClockIn({ ...abs, workedDates: ["2025-03-03"], now: at("2025-03-03", "12:00") }).ok).toBe(true);
  });
  it("turno nocturno: falta contada desde el inicio de ayer", () => {
    const n = { ...abs, shift: night12 };
    expect(canClockIn({ ...n, now: at("2025-03-04", "01:00") })).toEqual({ ok: false, code: "ABSENT" });
    expect(canClockIn({ ...n, now: at("2025-03-03", "19:30") }).ok).toBe(true);
  });

  const range = { shift: day8, tz: TZ, from: "2025-03-03", to: "2025-03-09", afterMinutes: 60, since: at("2025-03-01", "00:00") };
  it("absentDates: solo dias laborables sin entrada y ya vencidos", () => {
    const now = at("2025-03-07", "08:30"); // viernes: aun dentro de la hora limite
    expect(absentDates({ ...range, now, workedDates: ["2025-03-04"] })).toEqual(["2025-03-03", "2025-03-05", "2025-03-06"]);
  });
  it("absentDates: no cuenta turnos anteriores a la creacion del trabajador ni dias no laborables", () => {
    const now = at("2025-03-10", "12:00");
    expect(absentDates({ ...range, now, since: at("2025-03-05", "07:00"), workedDates: [] })).toEqual(["2025-03-05", "2025-03-06", "2025-03-07"]);
  });
  it("absentDates: turnos flexibles no generan falta", () => {
    expect(absentDates({ ...range, shift: flex, now: at("2025-03-10", "12:00"), workedDates: [] })).toEqual([]);
  });
  it("descuenta el dia completo por falta (sueldo / dias base)", () => {
    const config: PayrollConfig = { daysBaseMode: "FIXED_30", deductLate: true, deductEarlyLeave: true, deductFlexShortfall: false, deductAbsence: true, overtimeMultiplierPercent: 125 };
    const s = summarizeEmployee({ shift: day8, monthlySalaryCents: 150000, days: [], absentDays: 2, approvedOvertimeMinutes: 0, config, year: 2025, month: 3 });
    expect(s.absentDays).toBe(2);
    expect(s.discountCents).toBe(10000); // 2 x 1500000/30 centimos = 2 x 5000
    expect(summarizeEmployee({ shift: day8, monthlySalaryCents: 150000, days: [], absentDays: 2, approvedOvertimeMinutes: 0, config: { ...config, deductAbsence: false }, year: 2025, month: 3 }).discountCents).toBe(0);
  });
});

describe("pago hasta la fecha", () => {
  const config: PayrollConfig = { daysBaseMode: "FIXED_30", deductLate: true, deductEarlyLeave: true, deductFlexShortfall: false, deductAbsence: true, overtimeMultiplierPercent: 125 };
  const args = { shift: day8, monthlySalaryCents: 100000, days: [], absentDays: 1, approvedOvertimeMinutes: 0, year: 2026, month: 11 };

  it("devengado: 30 dias fijos, calendario y dias laborables", () => {
    expect(accruedDays("FIXED_30", 2026, 11, mondayToFriday, 27)).toBe(27);
    expect(accruedDays("FIXED_30", 2026, 12, mondayToFriday, 31)).toBe(30); // fin de mes = sueldo completo
    expect(accruedDays("CALENDAR", 2026, 12, mondayToFriday, 15)).toBe(15);
    expect(accruedDays("WORKING_DAYS", 2026, 11, mondayToFriday, 27)).toBe(referenceWorkdays());
    expect(accruedDays("FIXED_30", 2026, 11, mondayToFriday, null)).toBe(30);
  });
  it("mes en curso: sueldo ganado - descuentos", () => {
    const s = summarizeEmployee({ ...args, config, upToDay: 27 });
    expect(s.isPartial).toBe(true);
    expect(s.accruedSalaryCents).toBe(90000); // 27/30 de S/ 1,000
    expect(s.discountCents).toBe(3333); // 1 falta = 480 min
    expect(s.payToDateCents).toBe(90000 - 3333);
  });
  it("mes completo: coincide con sueldo - descuentos", () => {
    const s = summarizeEmployee({ ...args, config });
    expect(s.isPartial).toBe(false);
    expect(s.payToDateCents).toBe(100000 - 3333);
  });
});

/** Lun a vie entre el 1 y el 27 de noviembre de 2026. */
function referenceWorkdays(): number {
  let n = 0;
  for (let d = 1; d <= 27; d++) {
    const wd = new Date(Date.UTC(2026, 10, d)).getUTCDay();
    if (wd >= 1 && wd <= 5) n++;
  }
  return n;
}

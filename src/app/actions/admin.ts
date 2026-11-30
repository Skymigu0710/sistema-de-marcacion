"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { run, type FormState } from "@/server/action";
import { syncDetectedOvertime } from "@/server/clock";
import { prisma } from "@/server/db";
import { assertWritable, requireRole, UserError } from "@/server/session";
import { hhmmToMinute, parseMoneyToCents } from "@/lib/format";
import { localDateStr, zonedToUtc } from "@/lib/time";

const DEFAULT_EMPLOYEE_LIMIT = 10;
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const dateSchema = z.string().regex(dateRe, "Fecha inválida");

async function admin() {
  const s = await requireRole("ADMIN");
  assertWritable(s);
  return s;
}

async function audit(
  companyId: string,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  data: { before?: object; after?: object; reason?: string },
) {
  await prisma.auditLog.create({
    data: { companyId, actorId, action, entity, entityId, before: data.before, after: data.after, reason: data.reason },
  });
}

// ---------- Trabajadores ----------

const employeeSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre").max(80),
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(8, "La contraseña temporal debe tener al menos 8 caracteres").max(100),
  salary: z.string(),
  shiftId: z.string().min(1, "Elige un turno"),
  documentId: z.string().trim().max(20).optional(),
});

export async function createEmployee(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = employeeSchema.parse(Object.fromEntries(form));
    const salary = parseMoneyToCents(d.salary);
    if (salary === null) throw new UserError("Sueldo inválido. Ejemplo: 1500 o 1500.50");

    const shift = await prisma.shift.findFirst({ where: { id: d.shiftId, companyId: s.company.id } });
    if (!shift) throw new UserError("Turno no encontrado");
    const limit = (await prisma.plan.findUnique({ where: { id: s.company.planId ?? "" } }))?.maxEmployees ?? DEFAULT_EMPLOYEE_LIMIT;
    const count = await prisma.employee.count({ where: { companyId: s.company.id, active: true } });
    if (count >= limit) throw new UserError(`Tu plan permite hasta ${limit} trabajadores activos.`);
    if (await prisma.user.findUnique({ where: { email: d.email } })) throw new UserError("Ese correo ya está registrado.");

    const user = await prisma.user.create({
      data: {
        companyId: s.company.id,
        email: d.email,
        name: d.name,
        role: "WORKER",
        passwordHash: await bcrypt.hash(d.password, 10),
        mustChangePassword: true,
        employee: {
          create: {
            companyId: s.company.id,
            name: d.name,
            documentId: d.documentId || null,
            monthlySalaryCents: salary,
            shiftId: shift.id,
          },
        },
      },
      include: { employee: true },
    });
    await audit(s.company.id, s.user.id, "CREATE", "Employee", user.employee!.id, {
      after: { name: d.name, salary, shiftId: shift.id },
    });
    return "Trabajador creado";
  });
}

export async function updateEmployee(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({ id: z.string(), salary: z.string(), shiftId: z.string(), active: z.string().optional() })
      .parse(Object.fromEntries(form));
    const salary = parseMoneyToCents(d.salary);
    if (salary === null) throw new UserError("Sueldo inválido. Ejemplo: 1500 o 1500.50");
    const emp = await prisma.employee.findFirst({ where: { id: d.id, companyId: s.company.id } });
    if (!emp) throw new UserError("Trabajador no encontrado");
    const shift = await prisma.shift.findFirst({ where: { id: d.shiftId, companyId: s.company.id } });
    if (!shift) throw new UserError("Turno no encontrado");
    const active = d.active === "on";

    await prisma.$transaction([
      prisma.employee.update({ where: { id: emp.id }, data: { monthlySalaryCents: salary, shiftId: shift.id, active } }),
      prisma.user.update({ where: { id: emp.userId }, data: { active } }),
    ]);
    await audit(s.company.id, s.user.id, "UPDATE", "Employee", emp.id, {
      before: { salary: emp.monthlySalaryCents, shiftId: emp.shiftId, active: emp.active },
      after: { salary, shiftId: shift.id, active },
    });
    return "Trabajador actualizado";
  });
}

export async function resetEmployeePassword(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({ id: z.string(), password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres") })
      .parse(Object.fromEntries(form));
    const emp = await prisma.employee.findFirst({ where: { id: d.id, companyId: s.company.id } });
    if (!emp) throw new UserError("Trabajador no encontrado");
    await prisma.user.update({
      where: { id: emp.userId },
      data: { passwordHash: await bcrypt.hash(d.password, 10), mustChangePassword: true },
    });
    await audit(s.company.id, s.user.id, "RESET_PASSWORD", "Employee", emp.id, {});
    return "Contraseña restablecida";
  });
}

// ---------- Turnos ----------

export async function createShift(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({
        name: z.string().trim().min(2, "Escribe el nombre del turno").max(80),
        type: z.enum(["FIXED", "FLEXIBLE"]),
        start: z.string().optional(),
        end: z.string().optional(),
        targetHours: z.string().optional(),
        tolerance: z.string().optional(),
      })
      .parse(Object.fromEntries(form));
    const workDays = form.getAll("days").map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    if (workDays.length === 0) throw new UserError("Elige al menos un día de trabajo");

    let data;
    if (d.type === "FIXED") {
      if (!d.start || !d.end) throw new UserError("Indica la hora de inicio y fin");
      const startMinute = hhmmToMinute(d.start);
      const endMinute = hhmmToMinute(d.end);
      if (startMinute === endMinute) throw new UserError("El inicio y el fin no pueden ser iguales");
      const tol = Number(d.tolerance ?? 0);
      if (!Number.isInteger(tol) || tol < 0 || tol > 120) throw new UserError("Tolerancia inválida (0 a 120 minutos)");
      data = { startMinute, endMinute, toleranceMinutes: tol };
    } else {
      const h = Number(d.targetHours);
      if (!(h > 0 && h <= 24)) throw new UserError("La meta diaria debe estar entre 1 y 24 horas");
      data = { dailyTargetMinutes: Math.round(h * 60) };
    }
    const shift = await prisma.shift.create({
      data: { companyId: s.company.id, name: d.name, type: d.type, workDays, ...data },
    });
    await audit(s.company.id, s.user.id, "CREATE", "Shift", shift.id, { after: { name: d.name, type: d.type } });
    return "Turno creado";
  });
}

// ---------- Permisos de marcación anticipada ----------

export async function createPermission(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z.object({ employeeId: z.string(), date: dateSchema }).parse(Object.fromEntries(form));
    const emp = await prisma.employee.findFirst({ where: { id: d.employeeId, companyId: s.company.id } });
    if (!emp) throw new UserError("Trabajador no encontrado");
    await prisma.earlyClockPermission.upsert({
      where: { employeeId_date: { employeeId: emp.id, date: d.date } },
      create: { companyId: s.company.id, employeeId: emp.id, date: d.date, createdById: s.user.id },
      update: {},
    });
    return "Permiso asignado";
  });
}

export async function deletePermission(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const id = z.string().parse(form.get("id"));
    await prisma.earlyClockPermission.deleteMany({ where: { id, companyId: s.company.id } });
    return "Permiso eliminado";
  });
}

// ---------- Horas extras ----------

export async function decideOvertime(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z.object({ id: z.string(), decision: z.enum(["APPROVED", "REJECTED"]) }).parse(Object.fromEntries(form));
    const rec = await prisma.overtimeRecord.findFirst({ where: { id: d.id, companyId: s.company.id } });
    if (!rec) throw new UserError("Registro no encontrado");
    await prisma.overtimeRecord.update({ where: { id: rec.id }, data: { status: d.decision, decidedById: s.user.id } });
    await audit(s.company.id, s.user.id, d.decision, "OvertimeRecord", rec.id, {
      before: { status: rec.status, minutes: rec.minutes },
    });
    return d.decision === "APPROVED" ? "Horas extras aprobadas" : "Horas extras rechazadas";
  });
}

export async function assignOvertime(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({
        employeeId: z.string(),
        date: dateSchema,
        hours: z.coerce.number().min(0).max(24),
        minutes: z.coerce.number().int().min(0).max(59),
        note: z.string().trim().max(200).optional(),
      })
      .parse(Object.fromEntries(form));
    const total = Math.round(d.hours) * 60 + d.minutes;
    if (total <= 0) throw new UserError("Indica una cantidad de tiempo mayor a cero");
    const emp = await prisma.employee.findFirst({ where: { id: d.employeeId, companyId: s.company.id } });
    if (!emp) throw new UserError("Trabajador no encontrado");
    const rec = await prisma.overtimeRecord.create({
      data: {
        companyId: s.company.id,
        employeeId: emp.id,
        date: d.date,
        minutes: total,
        status: "APPROVED",
        origin: "ASSIGNED",
        note: d.note || null,
        decidedById: s.user.id,
      },
    });
    await audit(s.company.id, s.user.id, "ASSIGN", "OvertimeRecord", rec.id, { after: { minutes: total, date: d.date } });
    return "Horas extras asignadas";
  });
}

// ---------- Correcciones manuales de asistencia ----------

export async function addManualEntry(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({
        employeeId: z.string(),
        date: dateSchema,
        kind: z.enum(["IN", "OUT"]),
        time: z.string(),
        nextDay: z.string().optional(),
        reason: z.string().trim().min(3, "Escribe el motivo de la corrección").max(200),
      })
      .parse(Object.fromEntries(form));
    const emp = await prisma.employee.findFirst({ where: { id: d.employeeId, companyId: s.company.id } });
    if (!emp) throw new UserError("Trabajador no encontrado");
    let minute: number;
    try {
      minute = hhmmToMinute(d.time);
    } catch {
      throw new UserError("Hora inválida");
    }
    const at = zonedToUtc(d.date, minute + (d.nextDay === "on" ? 1440 : 0), s.company.timezone);
    await prisma.$transaction(async (tx) => {
      const e = await tx.timeEntry.create({
        data: { companyId: s.company.id, employeeId: emp.id, kind: d.kind, at, workDate: d.date, source: "ADMIN", note: d.reason },
      });
      await tx.auditLog.create({
        data: { companyId: s.company.id, actorId: s.user.id, action: "MANUAL_ENTRY", entity: "TimeEntry", entityId: e.id, after: { kind: d.kind, at: at.toISOString() }, reason: d.reason },
      });
      await syncDetectedOvertime(tx, emp, s.company, d.date);
    });
    return "Marcación agregada";
  });
}

export async function deleteEntry(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({ id: z.string(), reason: z.string().trim().min(3, "Escribe el motivo") })
      .parse(Object.fromEntries(form));
    const entry = await prisma.timeEntry.findFirst({ where: { id: d.id, companyId: s.company.id }, include: { employee: true } });
    if (!entry) throw new UserError("Marcación no encontrada");
    await prisma.$transaction(async (tx) => {
      await tx.timeEntry.delete({ where: { id: entry.id } });
      await tx.auditLog.create({
        data: { companyId: s.company.id, actorId: s.user.id, action: "DELETE_ENTRY", entity: "TimeEntry", entityId: entry.id, before: { kind: entry.kind, at: entry.at.toISOString() }, reason: d.reason },
      });
      await syncDetectedOvertime(tx, entry.employee, s.company, entry.workDate);
    });
    return "Marcación eliminada";
  });
}

// ---------- Configuración ----------

export async function updateEntry(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({
        id: z.string(),
        time: z.string(),
        nextDay: z.string().optional(),
        reason: z.string().trim().min(3, "Escribe el motivo de la corrección").max(200),
      })
      .parse(Object.fromEntries(form));
    const entry = await prisma.timeEntry.findFirst({ where: { id: d.id, companyId: s.company.id }, include: { employee: true } });
    if (!entry) throw new UserError("Marcación no encontrada");
    let minute: number;
    try {
      minute = hhmmToMinute(d.time);
    } catch {
      throw new UserError("Hora inválida");
    }
    const at = zonedToUtc(entry.workDate, minute + (d.nextDay === "on" ? 1440 : 0), s.company.timezone);
    await prisma.$transaction(async (tx) => {
      await tx.timeEntry.update({ where: { id: entry.id }, data: { at, source: "ADMIN", note: d.reason } });
      await tx.auditLog.create({
        data: {
          companyId: s.company.id,
          actorId: s.user.id,
          action: "UPDATE_ENTRY",
          entity: "TimeEntry",
          entityId: entry.id,
          before: { kind: entry.kind, at: entry.at.toISOString() },
          after: { kind: entry.kind, at: at.toISOString() },
          reason: d.reason,
        },
      });
      await syncDetectedOvertime(tx, entry.employee, s.company, entry.workDate);
    });
    return "Marcación corregida";
  });
}

export async function updateSettings(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await admin();
    const d = z
      .object({
        name: z.string().trim().min(2).max(80),
        timezone: z.string().refine((tz) => {
          try {
            localDateStr(new Date(), tz);
            return true;
          } catch {
            return false;
          }
        }, "Zona horaria inválida"),
        earlyWindowMinutes: z.coerce.number().int().min(0).max(240),
        absenceAfterMinutes: z.coerce.number().int().min(1).max(480),
        daysBaseMode: z.enum(["FIXED_30", "CALENDAR", "WORKING_DAYS"]),
        overtimeMultiplierPercent: z.coerce.number().int().min(100).max(300),
      })
      .parse(Object.fromEntries(form));
    const on = (k: string) => form.get(k) === "on";
    await prisma.company.update({
      where: { id: s.company.id },
      data: { ...d, deductAbsence: on("deductAbsence"), deductLate: on("deductLate"), deductEarlyLeave: on("deductEarlyLeave"), deductFlexShortfall: on("deductFlexShortfall") },
    });
    await audit(s.company.id, s.user.id, "UPDATE", "Company", s.company.id, { after: d });
    return "Configuración guardada";
  });
}

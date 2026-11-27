// Requiere la base de datos levantada (npm run db:up) y migrada. Ejecutar con: npm run test:int
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient, type Company, type Employee } from "@prisma/client";
import { clockIn, clockOut } from "@/server/clock";
import { buildReport } from "@/server/report";
import { zonedToUtc } from "@/lib/time";

const prisma = new PrismaClient();
const TZ = "America/Lima";
const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return zonedToUtc(date, h! * 60 + m!, TZ);
};

let company: Company;
let emp: Employee;
let other: Company;

beforeAll(async () => {
  company = await prisma.company.create({ data: { name: "Test SA", earlyWindowMinutes: 10 } });
  other = await prisma.company.create({ data: { name: "Otra SA" } });
  const shift = await prisma.shift.create({
    data: { companyId: company.id, name: "8h", type: "FIXED", workDays: [1, 2, 3, 4, 5], startMinute: 480, endMinute: 960, toleranceMinutes: 5 },
  });
  const user = await prisma.user.create({
    data: { companyId: company.id, email: `t-${Date.now()}@test.local`, name: "Ana", passwordHash: "x", role: "WORKER" },
  });
  emp = await prisma.employee.create({
    data: { companyId: company.id, userId: user.id, name: "Ana", monthlySalaryCents: 150000, shiftId: shift.id },
  });
});

afterAll(async () => {
  await prisma.company.deleteMany({ where: { id: { in: [company.id, other.id] } } });
  await prisma.$disconnect();
});

describe("flujo de marcación", () => {
  it("rechaza marcar antes de la ventana", async () => {
    await expect(clockIn(emp, company, at("2025-03-03", "07:00"))).rejects.toThrow(/Podrás hacerlo desde las 07:50/);
  });

  it("no permite dos entradas abiertas", async () => {
    await clockIn(emp, company, at("2025-03-03", "08:20")); // 15 min de tardanza
    await expect(clockIn(emp, company, at("2025-03-03", "08:21"))).rejects.toThrow(/entrada abierta/);
  });

  it("al salir tarde genera horas extras pendientes y salida anticipada se calcula", async () => {
    await clockOut(emp, company, at("2025-03-03", "17:30"));
    const ot = await prisma.overtimeRecord.findFirst({ where: { employeeId: emp.id, date: "2025-03-03" } });
    expect(ot).toMatchObject({ minutes: 90, status: "PENDING", origin: "DETECTED" });
  });

  it("reporte: descuenta tardanza y paga solo extras aprobadas", async () => {
    let [row] = await buildReport(company, 2025, 3);
    expect(row!.summary.lateMinutes).toBe(15);
    expect(row!.summary.discountCents).toBe(Math.round((150000 * 15) / (30 * 480)));
    expect(row!.summary.overtimeCents).toBe(0);
    expect(row!.pendingOvertimeMinutes).toBe(90);

    await prisma.overtimeRecord.updateMany({ where: { employeeId: emp.id }, data: { status: "APPROVED" } });
    [row] = await buildReport(company, 2025, 3);
    expect(row!.summary.approvedOvertimeMinutes).toBe(90);
    expect(row!.summary.overtimeCents).toBe(Math.round((150000 * 90 * 125) / (30 * 480 * 100)));
  });

  it("permite antes del horario con permiso del admin (día posterior)", async () => {
    await prisma.earlyClockPermission.create({
      data: { companyId: company.id, employeeId: emp.id, date: "2025-03-04", createdById: "admin" },
    });
    await expect(clockIn(emp, company, at("2025-03-05", "06:30"))).rejects.toThrow(/Aún no puedes marcar/);
    await clockIn(emp, company, at("2025-03-04", "06:30"));
    await clockOut(emp, company, at("2025-03-04", "16:00"));
  });

  it("aislamiento: otra empresa no ve datos", async () => {
    expect(await buildReport(other, 2025, 3)).toEqual([]);
  });
});


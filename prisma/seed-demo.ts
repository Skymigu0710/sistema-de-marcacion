// Datos de demostración para ver el registro de asistencia. Uso: npx tsx prisma/seed-demo.ts
// Es repetible: borra y vuelve a crear solo las marcaciones de los trabajadores demo.
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const COMPANY_NAME = process.env.DEMO_COMPANY ?? "R best king wash";
const PASSWORD = process.env.DEMO_PASSWORD ?? "Demo12345!";
const TZ = "America/Lima"; // UTC-5 todo el año

const hm = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h! * 60 + m!;
};
const ymd = (d: Date) => d.toISOString().slice(0, 10);
/** Instante UTC de una hora local de Lima (UTC-5). */
const at = (date: string, hhmm: string) => new Date(Date.parse(`${date}T00:00:00Z`) + (hm(hhmm) + 300) * 60000);

function todayLima(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

/** Últimos `n` días lunes a viernes anteriores a hoy, del más antiguo al más reciente. */
function lastWorkdays(n: number): string[] {
  const out: string[] = [];
  let d = new Date(`${todayLima()}T00:00:00Z`);
  while (out.length < n) {
    d = new Date(d.getTime() - 86400000);
    const wd = d.getUTCDay();
    if (wd >= 1 && wd <= 5) out.unshift(ymd(d));
  }
  return out;
}

type Day = [inAt: string, outAt: string] | null; // null = falta (sin marcación)

async function fillEntries(companyId: string, employeeId: string, dates: string[], days: Day[]) {
  await prisma.timeEntry.deleteMany({ where: { companyId, employeeId, workDate: { in: dates } } });
  await prisma.overtimeRecord.deleteMany({ where: { companyId, employeeId, date: { in: dates }, origin: "DETECTED" } });
  for (const [i, date] of dates.entries()) {
    const d = days[i];
    if (!d) continue;
    await prisma.timeEntry.createMany({
      data: [
        { companyId, employeeId, kind: "IN", at: at(date, d[0]), workDate: date },
        { companyId, employeeId, kind: "OUT", at: at(date, d[1]), workDate: date },
      ],
    });
    const over = hm(d[1]) - hm("16:00");
    if (over > 0) {
      await prisma.overtimeRecord.create({ data: { companyId, employeeId, date, minutes: over, origin: "DETECTED" } });
    }
  }
}

async function main() {
  const company = await prisma.company.findFirstOrThrow({ where: { name: COMPANY_NAME } });
  const shift = await prisma.shift.findFirstOrThrow({
    where: { companyId: company.id, type: "FIXED", startMinute: 480, endMinute: 960, workDays: { equals: [1, 2, 3, 4, 5] } },
  });

  // 1) Trabajador existente: 10 días de marcaciones.
  const maricielo = await prisma.employee.findFirstOrThrow({ where: { companyId: company.id, name: "Maricielo Alata" } });
  const tenDays = lastWorkdays(10);
  await fillEntries(company.id, maricielo.id, tenDays, [
    ["08:00", "16:00"],
    ["08:00", "16:00"],
    ["07:59", "16:03"],
    ["08:30", "16:00"], // tardanza de 25 min
    ["08:05", "16:00"], // dentro de la tolerancia
    ["07:55", "17:10"], // 70 min de horas extras
    ["08:00", "15:40"], // salida 20 min antes
    ["08:12", "16:00"], // tardanza de 7 min
    ["07:58", "16:00"],
    ["08:00", "16:02"],
  ]);

  // 2) Trabajador nuevo: 5 días hábiles, uno sin marcar (falta).
  const email = "carlos.demo@example.com";
  const user = await prisma.user.upsert({
    where: { email },
    create: { companyId: company.id, email, name: "Carlos Demo", role: "WORKER", passwordHash: await bcrypt.hash(PASSWORD, 10) },
    update: {},
  });
  const fiveDays = lastWorkdays(5);
  // createdAt antes del primer turno para que las faltas se cuenten desde entonces.
  const createdAt = at(fiveDays[0]!, "00:00");
  const carlos =
    (await prisma.employee.findUnique({ where: { userId: user.id } })) ??
    (await prisma.employee.create({
      data: { companyId: company.id, userId: user.id, name: "Carlos Demo", monthlySalaryCents: 100000, shiftId: shift.id, createdAt },
    }));
  await prisma.employee.update({ where: { id: carlos.id }, data: { createdAt } });
  await fillEntries(company.id, carlos.id, fiveDays, [
    ["08:00", "16:00"],
    ["08:20", "16:00"], // tardanza de 15 min
    null, // FALTA
    ["08:00", "16:00"],
    ["08:00", "15:50"], // salida 10 min antes
  ]);

  console.log(`Listo en "${company.name}".`);
  console.log(`- Maricielo Alata: ${tenDays[0]} a ${tenDays[9]} (10 días)`);
  console.log(`- Carlos Demo (${email} / ${PASSWORD}): ${fiveDays[0]} a ${fiveDays[4]}, falta el ${fiveDays[2]}`);
}

main().finally(() => prisma.$disconnect());

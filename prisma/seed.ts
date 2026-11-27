import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const plans = [
    { id: "plan-start", name: "Inicial", maxEmployees: 10, priceCents: 4900 },
    { id: "plan-growth", name: "Crecimiento", maxEmployees: 30, priceCents: 9900 },
    { id: "plan-pro", name: "Pro", maxEmployees: 100, priceCents: 19900 },
  ];
  for (const p of plans) {
    await prisma.plan.upsert({ where: { id: p.id }, create: p, update: p });
  }

  const email = (process.env.SUPERADMIN_EMAIL ?? "").toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD ?? "";
  if (email && password.length >= 12) {
    await prisma.user.upsert({
      where: { email },
      create: { email, name: "Super Admin", role: "SUPERADMIN", passwordHash: await bcrypt.hash(password, 10) },
      update: {},
    });
    console.log(`Super admin listo: ${email}`);
  } else {
    console.log("Planes creados. Define SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD (12+ caracteres) para crear el super admin.");
  }
}

main().finally(() => prisma.$disconnect());

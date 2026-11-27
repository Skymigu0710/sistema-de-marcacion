"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/server/action";
import { prisma } from "@/server/db";
import { createSession, destroySession, getSession, homeFor } from "@/server/session";

// Limitador simple en memoria (por proceso). Para producción multi-instancia usar Redis o similar.
const attempts = new Map<string, { count: number; resetAt: number }>();
function tooMany(key: string): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + 15 * 60000 });
    return false;
  }
  a.count++;
  return a.count > 8;
}

const DUMMY_HASH = bcrypt.hashSync("dummy-password", 10);

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Ingresa tu correo y contraseña." };
  if (tooMany(email)) return { error: "Demasiados intentos. Espera unos minutos e intenta de nuevo." };

  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok || !user.active) return { error: "Correo o contraseña incorrectos." };

  attempts.delete(email);
  await createSession(user.id);
  redirect(homeFor(user.role));
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

const registerSchema = z.object({
  company: z.string().trim().min(2, "Escribe el nombre de la empresa").max(80),
  name: z.string().trim().min(2, "Escribe tu nombre").max(80),
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(100),
});

const TRIAL_DAYS = 14;

const DEFAULT_SHIFTS = [
  { name: "Lun a Vie, 8 horas (08:00 a 16:00)", type: "FIXED", workDays: [1, 2, 3, 4, 5], startMinute: 480, endMinute: 960, toleranceMinutes: 5 },
  { name: "Lun a Sáb, 12 horas (07:00 a 19:00)", type: "FIXED", workDays: [1, 2, 3, 4, 5, 6], startMinute: 420, endMinute: 1140, toleranceMinutes: 5 },
  { name: "Part-time (09:00 a 13:00)", type: "FIXED", workDays: [1, 2, 3, 4, 5], startMinute: 540, endMinute: 780, toleranceMinutes: 5 },
  { name: "Flexible, meta 6 horas por día", type: "FLEXIBLE", workDays: [1, 2, 3, 4, 5], dailyTargetMinutes: 360 },
] as const;

export async function registerCompany(_: FormState, form: FormData): Promise<FormState> {
  const parsed = registerSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const d = parsed.data;

  if (await prisma.user.findUnique({ where: { email: d.email } })) {
    return { error: "Ese correo ya está registrado." };
  }
  const passwordHash = await bcrypt.hash(d.password, 10);

  const user = await prisma.$transaction(async (tx) => {
    const company = await tx.company.create({
      data: { name: d.company, trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86400000) },
    });
    await tx.shift.createMany({
      data: DEFAULT_SHIFTS.map((s) => ({ companyId: company.id, ...s, workDays: [...s.workDays] })),
    });
    return tx.user.create({
      data: { companyId: company.id, email: d.email, name: d.name, passwordHash, role: "ADMIN" },
    });
  });

  await createSession(user.id);
  redirect("/admin");
}


export async function changePassword(_: FormState, form: FormData): Promise<FormState> {
  const s = await getSession();
  if (!s) redirect("/login");
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  if (next.length < 8) return { error: "La nueva contraseña debe tener al menos 8 caracteres." };
  if (!(await bcrypt.compare(current, s.user.passwordHash))) return { error: "La contraseña actual no es correcta." };
  await prisma.user.update({
    where: { id: s.user.id },
    data: { passwordHash: await bcrypt.hash(next, 10), mustChangePassword: false },
  });
  return { ok: "Contraseña actualizada" };
}


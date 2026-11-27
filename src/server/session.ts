import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { jwtVerify, SignJWT } from "jose";
import type { Company, Employee, Role, User } from "@prisma/client";
import { accessLevel } from "@/domain/subscription";
import { prisma } from "./db";

const COOKIE = "session";
const MAX_AGE = 60 * 60 * 12; // 12 horas

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(s);
}

export async function createSession(userId: string): Promise<void> {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export type Session = {
  user: User;
  company: Company | null;
  employee: Employee | null;
  access: "FULL" | "READ_ONLY" | "BLOCKED";
};

/** Devuelve la sesión actual o null. Siempre relee el usuario de la base de datos. */
export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let userId: string | undefined;
  try {
    userId = (await jwtVerify(token, secret())).payload.sub;
  } catch {
    return null;
  }
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { company: true, employee: true },
  });
  if (!user || !user.active) return null;
  const { company, employee, ...u } = user;
  const access = company
    ? accessLevel(
        {
          status: company.subscriptionStatus,
          trialEndsAt: company.trialEndsAt,
          currentPeriodEnd: company.currentPeriodEnd,
        },
        new Date(),
      )
    : "FULL";
  return { user: u as User, company, employee, access };
}

export function homeFor(role: Role): string {
  return role === "ADMIN" ? "/admin" : role === "WORKER" ? "/worker" : "/superadmin";
}

/** Exige sesión con alguno de los roles. Redirige al login si no cumple. */
export async function requireRole(...roles: Role[]): Promise<Session & { company: Company }> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!roles.includes(s.user.role)) redirect(homeFor(s.user.role));
  if (!s.company) redirect("/login");
  return s as Session & { company: Company };
}

/** Para acciones del admin que modifican datos: falla si la suscripción no lo permite. */
export function assertWritable(s: Session): void {
  if (s.access !== "FULL") {
    throw new UserError("Tu suscripción no está activa. Renueva el pago para poder hacer cambios.");
  }
}

/** Error cuyo mensaje se puede mostrar tal cual al usuario. */
export class UserError extends Error {}

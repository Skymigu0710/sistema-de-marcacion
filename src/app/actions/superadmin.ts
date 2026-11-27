"use server";

import { z } from "zod";
import { run, type FormState } from "@/server/action";
import { prisma } from "@/server/db";
import { getSession, UserError } from "@/server/session";

export async function setSubscription(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await getSession();
    if (!s || s.user.role !== "SUPERADMIN") throw new UserError("No autorizado");
    const d = z
      .object({
        companyId: z.string(),
        status: z.enum(["TRIAL", "ACTIVE", "PAST_DUE", "CANCELED"]),
        planId: z.string().optional(),
        periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
      })
      .parse(Object.fromEntries(form));
    await prisma.company.update({
      where: { id: d.companyId },
      data: {
        subscriptionStatus: d.status,
        planId: d.planId || null,
        currentPeriodEnd: d.periodEnd ? new Date(`${d.periodEnd}T23:59:59Z`) : null,
      },
    });
    return "Suscripción actualizada";
  });
}

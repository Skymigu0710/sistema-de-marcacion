"use server";

import { run, type FormState } from "@/server/action";
import { clockIn, clockOut } from "@/server/clock";
import { requireRole, UserError } from "@/server/session";

export async function clockAction(_: FormState, form: FormData): Promise<FormState> {
  return run(async () => {
    const s = await requireRole("WORKER");
    if (!s.employee || !s.employee.active) throw new UserError("Tu cuenta de trabajador no está activa.");
    if (s.access === "BLOCKED") throw new UserError("La cuenta de la empresa está suspendida.");
    if (form.get("kind") === "OUT") {
      await clockOut(s.employee, s.company);
      return "Salida registrada";
    }
    await clockIn(s.employee, s.company);
    return "Entrada registrada";
  });
}

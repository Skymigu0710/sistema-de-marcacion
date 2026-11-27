import "server-only";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { UserError } from "./session";

export type FormState = { error?: string; ok?: string } | undefined;

/** Ejecuta una acción y convierte errores esperados en mensajes para el usuario. */
export async function run(fn: () => Promise<string | void>): Promise<FormState> {
  try {
    const msg = await fn();
    revalidatePath("/", "layout");
    return { ok: msg || "Guardado" };
  } catch (e) {
    if (e instanceof UserError) return { error: e.message };
    if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Datos inválidos" };
    console.error(e);
    return { error: "Ocurrió un error inesperado. Intenta de nuevo." };
  }
}

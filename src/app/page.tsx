import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/server/session";

export const dynamic = "force-dynamic";

export default async function Home() {
  const s = await getSession();
  redirect(s ? homeFor(s.user.role) : "/login");
}

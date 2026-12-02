"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { myMemberships, TENANT_COOKIE } from "@/lib/session";

export async function switchTenant(form: FormData) {
  const id = String(form.get("tenant_id") ?? "");
  const all = await myMemberships();
  if (all.some((m) => m.tenant_id === id)) {
    (await cookies()).set(TENANT_COOKIE, id, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 90 });
  }
  redirect("/capture");
}

"use server";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";

// Always answers the same way, so the form cannot be used to find out which emails have a login.
export async function requestReset(_prev: { sent?: boolean; error?: string } | null, form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: "Enter your email address." };
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL || `https://${h.get("host")}`;
  const supabase = await supabaseServer();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${base}/auth/callback?next=/reset` });
  return { sent: true };
}

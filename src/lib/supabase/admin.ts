import { createClient } from "@supabase/supabase-js";

// Service-role client. Server only, never imported by a client component. Used by the public QR page, which has no
// signed-in user; it can call only the two functions granted to service_role (capture_lead_internal, qr_form_config).
export function supabaseAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

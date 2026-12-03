import { pushPending } from "@/lib/push";

export const dynamic = "force-dynamic";

// Retry sweep for visits that did not reach Zeeder Leads the first time. Called on a schedule with
// Authorization: Bearer <CRON_SECRET> (Vercel Cron sends this header itself). Fails closed when CRON_SECRET is unset.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("unauthorized", { status: 401 });
  return Response.json(await pushPending());
}

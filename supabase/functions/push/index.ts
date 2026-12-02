// LTP Factory Superapp — push
// Sends phone alarms that ring even when the app is closed:
//  · dryer loads: "due soon" (Settings → dryer warning minutes before) and "due now", to the person who started the load
//  · gas emergency: to every Supervisor, Manager and Superadmin
// It only sends what is due and marks it sent, so calling it often is safe. The Drive Sync calls it every minute,
// and the app calls it the moment someone presses GAS EMERGENCY.
//
// Deploy: Dashboard → Edge Functions → Deploy a new function → name "push" → paste this file → Deploy.
//   Then the function's Details → turn OFF "Verify JWT" (the Drive Sync calls it with the secret key, which is not a JWT).
// Secrets (Edge Functions → Secrets): VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY from app/secrets/vapid.txt.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
// keys are checked on each call, so a missing or mistyped secret gives a clear message instead of a crash
function vapid(): string | null {
  const pub = (Deno.env.get("VAPID_PUBLIC_KEY") || "").trim(), priv = (Deno.env.get("VAPID_PRIVATE_KEY") || "").trim();
  if (!pub) return "secret VAPID_PUBLIC_KEY is missing";
  if (!priv) return "secret VAPID_PRIVATE_KEY is missing";
  if (pub.length !== 87) return `VAPID_PUBLIC_KEY should be 87 characters, it is ${pub.length}`;
  if (priv.length !== 43) return `VAPID_PRIVATE_KEY should be 43 characters, it is ${priv.length}`;
  try { webpush.setVapidDetails("https://app.tinylaundries.com", pub, priv); return null; }
  catch (e) { return "VAPID keys rejected: " + String((e as Error).message || e); }
}
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const hhmm = (t: string | number) =>
  new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Singapore" });

type Msg = { title: string; body: string; tag: string; urgent?: boolean };
let sent = 0, gone = 0, failed = 0;

async function sendTo(staffIds: string[], msg: Msg) {
  if (!staffIds.length) return;
  const { data: subs, error } = await sb.from("push_subs").select("endpoint,sub").in("staff_id", staffIds);
  if (error) throw error;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(msg), { TTL: 900, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { gone++; await sb.from("push_subs").delete().eq("endpoint", s.endpoint); }   // phone unsubscribed
      else { failed++; console.error("push", code, String(e)); }
    }
  }));
}

async function dryers() {
  const { data: cfg } = await sb.from("app_config").select("value").eq("key", "dryWarn").maybeSingle();
  const warn = Number(cfg?.value ?? 5) || 0;
  const now = Date.now();
  const { data: loads, error } = await sb.from("dryer_loads").select("id,dryer,items,due_at,by,push_stage")
    .is("done_at", null).not("due_at", "is", null).lt("push_stage", 2)
    .lte("due_at", new Date(now + warn * 60000).toISOString())
    .gte("due_at", new Date(now - 6 * 3600000).toISOString());     // a load forgotten for hours is not rung again
  if (error) throw error;
  for (const l of loads || []) {
    const stage = now >= Date.parse(l.due_at) ? 2 : 1;
    if (stage <= l.push_stage) continue;
    // claim it first, so two calls at the same moment cannot both send
    const { data: won } = await sb.from("dryer_loads").update({ push_stage: stage }).eq("id", l.id).lt("push_stage", stage).select("id");
    if (!won || !won.length) continue;
    const what = `${l.dryer} · ${(l.items || []).join(" + ")}`;
    await sendTo([l.by], {
      title: stage === 2 ? "⏰ Dryer ready now" : "⏰ Dryer due soon",
      body: stage === 2 ? `${what} is due now. Check it and move to Stage 2.` : `${what} is due at ${hhmm(l.due_at)}.`,
      tag: l.id, urgent: stage === 2,
    });
  }
}

async function alerts() {
  const { data: list, error } = await sb.from("alerts").select("id,kind,note,by,at")
    .is("pushed_at", null).is("closed_at", null).gte("at", new Date(Date.now() - 3600000).toISOString());
  if (error) throw error;
  if (!list || !list.length) return;
  const { data: bosses } = await sb.from("staff").select("id").eq("active", true).neq("role", "Staff");
  for (const a of list) {
    const { data: won } = await sb.from("alerts").update({ pushed_at: new Date().toISOString() }).eq("id", a.id).is("pushed_at", null).select("id");
    if (!won || !won.length) continue;
    const { data: who } = await sb.from("staff").select("name").eq("id", a.by).maybeSingle();
    await sendTo((bosses || []).map((s) => s.id), {
      title: "🚨 GAS EMERGENCY",
      body: `Pressed by ${who?.name || "someone"} at ${hhmm(a.at)}. Dryers OFF, gas valve closed. Open the app.`,
      tag: a.id, urgent: true,
    });
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  sent = gone = failed = 0;
  const bad = vapid();
  if (bad) return reply({ sent, gone, failed, errors: [bad] }, 500);
  const errors: string[] = [];
  for (const f of [alerts, dryers]) { try { await f(); } catch (e) { errors.push(f.name + ": " + String((e as Error).message || e)); } }
  return reply({ sent, gone, failed, errors }, errors.length ? 500 : 200);
});

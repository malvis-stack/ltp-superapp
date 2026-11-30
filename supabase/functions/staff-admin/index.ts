// LTP Factory Superapp — staff-admin
// Adds people, resets PINs, changes roles. Runs on Supabase with the service role, so it can create logins.
// Deploy: Dashboard → Edge Functions → Deploy a new function → name "staff-admin" → paste this file → Deploy.
//
// Rules (same as the prototype's Settings → Staff):
//  · Superadmin can do anything.
//  · Manager can add people and reset PINs for Staff and Supervisors, and move people between Staff and Supervisor.
//  · Nobody else can use it.
//  · "bootstrap" works only once, while the staff list is still empty (first-time setup).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LEVEL: Record<string, number> = { Staff: 1, Supervisor: 2, Manager: 3, Superadmin: 4 };
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const randomPw = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))));

async function makePerson(name: string, role: string, pin: string, roster = false) {
  const pw = randomPw();
  const email = `s${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}@staff.tinylaundries.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true, user_metadata: { name } });
  if (error) throw error;
  const id = data.user.id;
  const ins = await admin.from("staff").insert({ id, name: name.trim().toUpperCase(), role, roster });
  if (ins.error) { await admin.auth.admin.deleteUser(id); throw ins.error; }
  const p = await admin.rpc("admin_set_pin", { p_id: id, p_pin: pin, p_pw: pw });
  if (p.error) throw p.error;
  return id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return reply("ok");
  try {
    const body = await req.json();
    const act = body.action as string;

    // ── first-time setup: create everyone (only while the staff table is empty) ──
    if (act === "bootstrap") {
      const { count } = await admin.from("staff").select("id", { count: "exact", head: true });
      if ((count ?? 0) > 0) return reply({ error: "Already set up" }, 403);
      // each person gets their own random start PIN (handed out on a slip); they choose a new one at first login
      const list = body.staff as { name: string; role: string; roster?: boolean }[];
      const pins: { name: string; role: string; pin: string }[] = [];
      for (const s of list) {
        const pin = String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, "0");
        await makePerson(s.name, s.role, pin, !!s.roster);
        pins.push({ name: s.name.trim().toUpperCase(), role: s.role, pin });
      }
      return reply({ ok: true, made: pins.length, pins });
    }

    // ── everything else needs a signed-in Manager or Superadmin ──
    const jwt = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: who } = await admin.auth.getUser(jwt);
    if (!who?.user) return reply({ error: "Please sign in again" }, 401);
    const { data: me } = await admin.from("staff").select("id,name,role,active").eq("id", who.user.id).single();
    if (!me?.active || LEVEL[me.role] < 3) return reply({ error: "Managers only" }, 403);
    const superadmin = me.role === "Superadmin";
    const mayTouch = (role: string) => superadmin || LEVEL[role] <= 2;

    if (act === "add") {
      if (!mayTouch(body.role)) return reply({ error: "Only the Superadmin can add that role" }, 403);
      if (!/^\d{4}$/.test(String(body.pin))) return reply({ error: "PIN must be 4 digits" }, 400);
      const id = await makePerson(String(body.name), body.role, String(body.pin), !!body.roster && superadmin);
      return reply({ ok: true, id });
    }

    const { data: t } = await admin.from("staff").select("id,name,role").eq("id", body.id).single();
    if (!t) return reply({ error: "Person not found" }, 404);
    if (!mayTouch(t.role)) return reply({ error: "Only the Superadmin can change this person" }, 403);

    if (act === "reset_pin") {
      if (!/^\d{4}$/.test(String(body.pin))) return reply({ error: "PIN must be 4 digits" }, 400);
      const r = await admin.rpc("admin_set_pin", { p_id: t.id, p_pin: String(body.pin) });
      if (r.error) throw r.error;
      return reply({ ok: true });
    }
    if (act === "update") {
      const patch: Record<string, unknown> = {};
      if (body.role !== undefined) { if (!mayTouch(body.role)) return reply({ error: "Only the Superadmin can give that role" }, 403); patch.role = body.role; }
      if (body.active !== undefined) { patch.active = !!body.active; patch.left_at = body.active ? null : new Date().toISOString().slice(0, 10); }
      if (body.name !== undefined) patch.name = String(body.name).trim().toUpperCase();
      if (body.roster !== undefined) { if (!superadmin) return reply({ error: "Only the Superadmin can change Roster builder access" }, 403); patch.roster = !!body.roster; }
      const r = await admin.from("staff").update(patch).eq("id", t.id);
      if (r.error) throw r.error;
      return reply({ ok: true });
    }
    return reply({ error: "Unknown action" }, 400);
  } catch (e) {
    return reply({ error: String((e as Error)?.message || e) }, 500);
  }
});

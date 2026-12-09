#!/usr/bin/env node
// Moves the synthetic demo clinic's dates so "today" in the data is today again.
// Immutable history rows (reports, events) are left as they are. Local Supabase only. Dry-run unless --apply is passed. Touches rows of the demo clinic only.
import pg from "pg";
import { readSupabaseStatusEnv, assertLocalOnlyTargets } from "./lib/local-supabase-env.mjs";

const DEMO_ORG = "00000000-0000-4000-8000-00000000d901";
const ANCHOR_PLAN = "00000000-0000-4000-8000-00000000da01";
const apply = process.argv.includes("--apply");
const forced = process.argv.find((arg) => arg.startsWith("--days="));

const env = readSupabaseStatusEnv();
assertLocalOnlyTargets(env);

const client = new pg.Client({ connectionString: env.DB_URL });
await client.connect();
try {
  const { rows } = await client.query(
    `select (now() at time zone 'Europe/Istanbul')::date as today, p.start_date as anchor
       from public.care_plans p where p.organization_id = $1 and p.id = $2`,
    [DEMO_ORG, ANCHOR_PLAN]
  );
  if (rows.length !== 1) throw new Error("Demo clinic anchor plan not found; run demo:setup first.");
  const days = forced
    ? Number(forced.split("=")[1])
    : Math.round((new Date(rows[0].today) - new Date(rows[0].anchor)) / 86400000);
  if (!Number.isInteger(days)) throw new Error("Invalid day offset.");
  console.log(JSON.stringify({ action: "demo:refresh-dates", demoClinicOnly: true, shiftDays: days, apply }));
  if (days === 0 || !apply) {
    console.log(days === 0 ? "Already current." : "Dry run: pass --apply to shift.");
    process.exit(0);
  }
  await client.query("begin");
  const interval = `${days} days`;
  await client.query("select set_config('app.creating_care_plan_snapshot','on',true)");
  const steps = [
    ["appointments", `update public.appointments set starts_at = starts_at + $2::interval, ends_at = ends_at + $2::interval where organization_id = $1`],
    ["care_plan_days", `update public.care_plan_days set scheduled_date = scheduled_date + $2::interval where organization_id = $1`],
    ["care_plans", `update public.care_plans set start_date = start_date + $2::interval, end_date = end_date + $2::interval, control_date = control_date + $2::interval where organization_id = $1`]
  ];
  for (const [label, sql] of steps) {
    const result = await client.query(sql, [DEMO_ORG, interval]);
    console.log(`${label}: ${result.rowCount} rows`);
  }
  await client.query("commit");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("demo:refresh-dates failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}

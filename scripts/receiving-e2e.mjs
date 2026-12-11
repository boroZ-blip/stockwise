#!/usr/bin/env node
// Live verification of the record_received_stock RPC against the existing
// stockwise project. All data is synthetic; no secrets are printed.
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PASSWORD = process.env.SEED_TEST_USER_PASSWORD;

async function signIn(email) {
  const client = createClient(URL, ANON, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.code}`);
  return client;
}

let failures = 0;
function check(name, condition, extra = "") {
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!condition) failures++;
}

const PRODUCT_ID = 7;
const KEY = "00000000-0000-4000-8000-" + Date.now().toString(16).padStart(12, "0").slice(-12);

const owner = await signIn("owner@stockwise.test");

// Baseline recorded quantity via list_products.
const { data: before } = await owner.rpc("list_products");
const beforeRow = before.find((p) => Number(p.product_id) === PRODUCT_ID);
const beforeQty = Number(beforeRow.recorded_quantity);
check("baseline quantity readable", Number.isInteger(beforeQty), `qty=${beforeQty}`);

const payload = {
  p_product_id: PRODUCT_ID,
  p_quantity: 5,
  p_supplier: "Synthetic Supplier",
  p_purchase_cost: 8.5,
  p_reference_number: "REF-RECEIVING-TEST-001",
  p_received_date: "2026-12-06",
  p_client_reference: KEY,
};

// 1. Successful receiving.
const res1 = await owner.rpc("record_received_stock", payload);
check("receiving succeeds as Owner", !res1.error && res1.data?.idempotent_replay === false, res1.error?.code ?? "");
const movementId = res1.data?.movement_id;
check("returns movement id + new quantity", res1.data?.recorded_quantity === beforeQty + 5, `qty ${beforeQty} -> ${res1.data?.recorded_quantity}`);

// 2. Idempotent retry: same key + same details returns original, no double count.
const res2 = await owner.rpc("record_received_stock", payload);
check("retry returns replay flag", res2.data?.idempotent_replay === true, res2.error?.code ?? "");
check("retry returns same movement", String(res2.data?.movement_id) === String(movementId));
check("retry does not change quantity", res2.data?.recorded_quantity === beforeQty + 5);

// 3. Same key, different details -> conflict 40001.
const res3 = await owner.rpc("record_received_stock", { ...payload, p_quantity: 9 });
check("key conflict rejected", res3.error?.code === "40001", res3.error?.code ?? "");

// 4. Invalid inputs.
const res4 = await owner.rpc("record_received_stock", { ...payload, p_client_reference: KEY + "-b", p_quantity: 0 });
check("quantity 0 rejected", res4.error?.code === "22023", res4.error?.code ?? "");
const res5 = await owner.rpc("record_received_stock", { ...payload, p_client_reference: KEY + "-c", p_supplier: "  " });
check("blank supplier rejected", res5.error?.code === "22023", res5.error?.code ?? "");
const res6 = await owner.rpc("record_received_stock", { ...payload, p_client_reference: KEY + "-d", p_product_id: 999999 });
check("unknown product -> not found", res6.error?.code === "P0002", res6.error?.code ?? "");

// 5. Atomicity: the invalid attempts created no movements and changed no quantity.
const { data: after } = await owner.rpc("list_products");
const afterQty = Number(after.find((p) => Number(p.product_id) === PRODUCT_ID).recorded_quantity);
check("quantity only changed by the one receiving", afterQty === beforeQty + 5, `qty=${afterQty}`);

// 6. Movement visible in history with received type.
// Phase 1 (M-3): direct stock_movement SELECT is revoked from client roles and
// the read RPC deliberately withholds supplier/cost/reference. This local
// tooling script therefore verifies receiving evidence through the local-only
// service-role client (same pattern as scripts/demo-e2e.mjs); app code never
// uses it.
const admin = createClient(URL, SERVICE);
const { data: moves, error: movesErr } = await admin.from("stock_movement").select("movement_id, movement_type, quantity, supplier, purchase_cost, reference_number").eq("movement_id", movementId);
check("movement row stored", !movesErr && moves.length === 1 && moves[0].movement_type === "received" && moves[0].quantity === 5);

// 7. Cashier denied.
const cashier = await signIn("cashier@stockwise.test");
const res7 = await cashier.rpc("record_received_stock", { ...payload, p_client_reference: KEY + "-e" });
check("Cashier denied (42501)", res7.error?.code === "42501", res7.error?.code ?? "");

// 8. Audit row written. (audit_log readable by Owner/Manager via RLS.)
const { data: audit, error: auditErr } = await owner.from("audit_log").select("action_type, action_ref").eq("action_ref", `movement:${movementId}`);
check("audit row written", !auditErr && audit.length === 1 && audit[0].action_type === "Stock Received", auditErr?.code ?? "");

console.log(failures === 0 ? "\nALL RECEIVING CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);

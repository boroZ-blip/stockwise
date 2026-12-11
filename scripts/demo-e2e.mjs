#!/usr/bin/env node
/**
 * One-off live end-to-end test against the EXISTING Stockwise project.
 * Synthetic demo data only (.test accounts + uniquely-named products).
 * Never prints keys or passwords. Exits non-zero on any failure.
 */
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

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_TEST_USER_PASSWORD;

if (!url || !anonKey || !serviceKey || !password) {
  console.error("Missing Supabase env values");
  process.exit(1);
}

const runId = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
const productName = `Demo Synthetic Widget ${runId}`;
const clientRef = `${runId}-sale`;

function fail(msg, err) {
  console.error(`FAIL: ${msg}`);
  if (err) console.error(JSON.stringify(err, null, 2).slice(0, 2000));
  process.exit(1);
}

async function signInAs(email) {
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) fail(`sign in ${email}`, error);
  return client;
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Reference data sanity (service role bypasses RLS for verification only)
const { data: methods, error: methodsError } = await admin
  .from("payment_method")
  .select("payment_method_id, method_name");
if (methodsError) fail("read payment_method", methodsError);
const cash = methods.find((m) => m.method_name === "cash");
if (!cash) fail("cash payment method missing", methods);
console.log(`cash payment_method_id=${cash.payment_method_id}`);

// 1. Product creation (Owner)
const owner = await signInAs("owner@stockwise.test");
const { data: newId, error: createError } = await owner.rpc("create_product", {
  p_product_name: productName,
  p_brand_name: "SyntheticBrand",
  p_variant: "Standard",
  p_selling_price: 12.5,
  p_cost: 8.0,
  p_low_stock_level: 2,
  p_supplier: "Synthetic Supplier",
});
if (createError) fail("create_product", createError);
const productId = Number(newId);
console.log(`create_product OK product_id=${productId}`);

// 2. Read back
const { data: got, error: getError } = await owner.rpc("get_product", { p_product_id: productId });
if (getError) fail("get_product", getError);
console.log(`get_product OK recorded_quantity=${got.recorded_quantity} updated_at=${got.updated_at}`);

// 3. Edit (price change + optimistic concurrency token)
const { error: updateError } = await owner.rpc("update_product", {
  p_product_id: productId,
  p_product_name: productName,
  p_brand_name: "SyntheticBrand",
  p_variant: "Standard",
  p_selling_price: 13.0,
  p_cost: 8.0,
  p_low_stock_level: 2,
  p_supplier: "Synthetic Supplier",
  p_expected_updated_at: got.updated_at,
});
if (updateError) fail("update_product", updateError);
const { data: got2, error: get2Error } = await owner.rpc("get_product", { p_product_id: productId });
if (get2Error) fail("get_product after update", get2Error);
if (Number(got2.selling_price) !== 13.0) fail("price edit not applied", got2);
console.log(`update_product OK new price=${got2.selling_price}`);

// 4. Synthetic stock setup via the atomic receiving RPC (create_product
// starts at 0 by design D-8). Direct `recorded_quantity` UPDATEs are
// forbidden: every quantity change must be a stock movement so the recorded
// quantity equals the signed movement sum. The +10 opening balance is
// recorded truthfully as a received movement.
const { data: seeded, error: seedError } = await owner.rpc("record_received_stock", {
  p_product_id: productId,
  p_quantity: 10,
  p_supplier: "Synthetic Supplier",
  p_purchase_cost: 8.0,
  p_reference_number: `${runId}-opening`,
  p_received_date: null,
  p_client_reference: `${runId}-opening-receiving`,
});
if (seedError) fail("seed synthetic stock", seedError);
if (!seeded || Number(seeded.recorded_quantity) !== 10) fail("seeded quantity wrong", seeded);
console.log("synthetic stock seeded via record_received_stock: recorded_quantity=10");
const { data: before, error: beforeError } = await admin
  .from("product")
  .select("recorded_quantity")
  .eq("product_id", productId)
  .single();
if (beforeError) fail("read product quantity", beforeError);
console.log(`stock before sale=${before.recorded_quantity}`);

// 5. Complete POS sale (Cashier): 2 units at reviewed price 13.00, cash, 30 received
const cashier = await signInAs("cashier@stockwise.test");
const { data: sale, error: saleError } = await cashier.rpc("create_sale", {
  p_lines: [{ product_id: productId, quantity: 2, expected_price: 13.0 }],
  p_payment_method_id: cash.payment_method_id,
  p_amount_received: 30,
  p_provider_name: null,
  p_reference_number: null,
  p_account_name: null,
  p_account_number: null,
  p_actor_context: "human",
  p_client_reference: clientRef,
});
if (saleError) fail("create_sale", saleError);
console.log(`create_sale OK keys=${Object.keys(sale).join(",")}`);
if (sale.sale_id == null || sale.total_amount == null) fail("sale result missing ids", sale);
if (Number(sale.total_amount) !== 26.0) fail("total mismatch, expected 26.00", sale);
console.log(`sale_id=${sale.sale_id} total_amount=${sale.total_amount} receipt=${sale.receipt_id ?? sale.receiptId ?? "n/a"}`);

// 6. Verify stock deduction + movement (service role)
const { data: after, error: afterError } = await admin
  .from("product")
  .select("recorded_quantity")
  .eq("product_id", productId)
  .single();
if (afterError) fail("read product quantity after sale", afterError);
const expected = before.recorded_quantity - 2;
if (after.recorded_quantity !== expected) {
  fail(`stock deduction wrong: before=${before.recorded_quantity} after=${after.recorded_quantity} expected=${expected}`, null);
}
console.log(`stock after sale=${after.recorded_quantity} (deduction OK)`);

const { data: movements, error: movError } = await admin
  .from("stock_movement")
  .select("movement_id, movement_type, quantity, sale_id, recorded_by")
  .eq("sale_id", sale.sale_id);
if (movError) fail("read stock_movement", movError);
if (!movements || movements.length === 0) fail("no stock movement recorded for sale", sale);
const mv = movements[0];
if (mv.movement_type !== "sale" || Number(mv.quantity) !== -2) fail("movement shape wrong", mv);
console.log(`stock_movement OK type=${mv.movement_type} quantity=${mv.quantity} movement_id=${mv.movement_id}`);

// 7. Verify payment + receipt rows exist
const { data: payments, error: payError } = await admin
  .from("payment")
  .select("payment_id, amount_charged, amount_received")
  .eq("sale_id", sale.sale_id);
if (payError) fail("read payment", payError);
if (!payments || payments.length !== 1 || Number(payments[0].amount_charged) !== 26.0) {
  fail("payment row wrong", payments);
}
console.log(`payment OK amount_charged=${payments[0].amount_charged} amount_received=${payments[0].amount_received}`);

const { data: receipts, error: recError } = await admin
  .from("receipt")
  .select("receipt_id")
  .eq("sale_id", sale.sale_id);
if (recError) fail("read receipt", recError);
if (!receipts || receipts.length !== 1) fail("receipt row wrong", receipts);
console.log(`receipt OK receipt_id=${receipts[0].receipt_id}`);

console.log(`SUMMARY: product_id=${productId} sale_id=${sale.sale_id} ALL CHECKS PASSED`);

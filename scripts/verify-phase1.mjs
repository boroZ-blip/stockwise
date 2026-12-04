#!/usr/bin/env node
/**
 * Phase 1 verification against the deployed Stockwise project.
 *
 *   1. Schema: every approved ERD entity is exposed by PostgREST.
 *   2. Authentication: each of the four fictional test accounts can sign in.
 *   3. RLS: cross-account isolation, sensitive-table restrictions, chat
 *      ownership, the price-change guard and the deny-by-default write posture.
 *
 * Usage: node scripts/verify-phase1.mjs
 * Uses .env.local (gitignored). Prints PASS/FAIL only — never key material.
 */
import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_TEST_USER_PASSWORD;

if (!url || !anonKey || !serviceKey || !password) {
  console.error("Missing Supabase environment values in .env.local");
  process.exit(1);
}

const EXPECTED_TABLES = [
  "role", "user_account", "user_device", "product", "payment_method", "sale",
  "sale_line_item", "receipt", "payment", "stock_movement", "inventory_count",
  "count_line", "inventory_adjustment", "return_refund", "correction",
  "cancellation", "authorization", "audit_log", "chat_session", "chat_message",
];

const results = [];
function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function signIn(email) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return client;
}

function isPermissionDenied(error) {
  if (!error) return false;
  return error.code === "42501" || error.code === "42P01" || /permission denied|row-level security/i.test(error.message);
}

async function main() {
  // ------------------------------------------------------------------ schema
  // Introspection only: the anon role deliberately has no table privileges, so
  // the public OpenAPI spec is empty by design. Use the server key to read the
  // schema definition (no data is read).
  const specResponse = await fetch(`${url}/rest/v1/`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, Accept: "application/openapi+json" },
  });
  const spec = await specResponse.json();
  const schemas = spec.definitions ?? spec.components?.schemas ?? {};
  const defined = Object.keys(schemas);
  const missing = EXPECTED_TABLES.filter((table) => !defined.includes(table));
  record(`schema exposes all 20 approved entities (${defined.length} tables introspected)`, missing.length === 0,
    missing.length ? `missing: ${missing.join(", ")}` : "");

  const columnsOf = (table) => Object.keys(schemas[table]?.properties ?? {});
  const entityChecks = [
    ["user_account", ["user_id", "full_name", "username", "email", "mobile_number", "status", "role_id"]],
    ["product", ["product_id", "product_name", "brand_name", "variant", "selling_price", "cost", "recorded_quantity", "low_stock_level", "supplier"]],
    ["payment", ["payment_id", "sale_id", "payment_method_id", "provider_name", "reference_number", "account_name", "account_number", "amount_charged", "amount_received", "payment_datetime"]],
    ["stock_movement", ["movement_id", "product_id", "sale_id", "movement_type", "quantity", "movement_datetime", "reason", "supplier", "purchase_cost", "reference_number", "recorded_by"]],
    ["count_line", ["count_line_id", "count_id", "product_id", "system_quantity", "counted_quantity", "difference"]],
    ["correction", ["correction_id", "target_sale_id", "target_movement_id", "original_values", "corrected_values", "reason", "recorded_by"]],
    ["chat_message", ["message_id", "session_id", "sender_type", "message_content", "sent_at"]],
  ];
  for (const [table, expected] of entityChecks) {
    const actual = columnsOf(table);
    const absent = expected.filter((column) => !actual.includes(column));
    record(`${table} carries its approved attributes`, absent.length === 0,
      absent.length ? `missing: ${absent.join(", ")}` : `${expected.length} attributes`);
  }

  // ---------------------------------------------------------- authentication
  const owner = await signIn("owner@stockwise.test");
  record("Owner account can sign in", true, "owner@stockwise.test");
  const manager = await signIn("manager@stockwise.test");
  record("Manager account can sign in", true, "manager@stockwise.test");
  const cashier = await signIn("cashier@stockwise.test");
  record("Cashier account can sign in", true, "cashier@stockwise.test");
  const inventory = await signIn("inventory@stockwise.test");
  record("Inventory Staff account can sign in", true, "inventory@stockwise.test");

  // ------------------------------------------------------------- role model
  const { data: roles, error: roleError } = await owner.from("role").select("role_name").order("role_name");
  const roleNames = (roles ?? []).map((row) => row.role_name).sort();
  record("four approved roles are present",
    !roleError && roleNames.length === 4 &&
      ["Cashier", "Inventory Staff", "Manager", "Owner"].every((name) => roleNames.includes(name)),
    roleError ? roleError.message : roleNames.join(", "));

  const { data: ownerAccounts } = await owner.from("user_account").select("user_id, role_id ( role_name )");
  record("Owner reads every account row (FR-022)", (ownerAccounts ?? []).length === 4, `${(ownerAccounts ?? []).length} rows`);

  const { data: cashierAccounts } = await cashier.from("user_account").select("user_id");
  record("Cashier reads only its own account row", (cashierAccounts ?? []).length === 1, `${(cashierAccounts ?? []).length} rows`);

  // ------------------------------------------------------ sensitive tables
  const { data: cashierAudit, error: cashierAuditError } = await cashier.from("audit_log").select("log_id");
  record("Cashier sees no audit-log rows (FR-096/FR-017)", !cashierAuditError && (cashierAudit ?? []).length === 0,
    cashierAuditError ? cashierAuditError.message : `${(cashierAudit ?? []).length} rows`);

  const { data: cashierRefunds, error: cashierRefundError } = await cashier.from("return_refund").select("return_refund_id");
  record("Cashier sees no return/refund rows (FR-019/FR-017)",
    !cashierRefundError && (cashierRefunds ?? []).length === 0,
    cashierRefundError ? cashierRefundError.message : `${(cashierRefunds ?? []).length} rows`);

  const { data: cashierApprovals, error: cashierApprovalError } = await cashier.from("authorization").select("authorization_id");
  record("Cashier sees no approval rows",
    !cashierApprovalError && (cashierApprovals ?? []).length === 0,
    cashierApprovalError ? cashierApprovalError.message : `${(cashierApprovals ?? []).length} rows`);

  // ------------------------------------------------------- deny-by-default
  const { error: cashierSaleInsert } = await cashier
    .from("sale")
    .insert({ sale_datetime: new Date().toISOString(), recorded_by: "00000000-0000-0000-0000-000000000000", payment_method_id: 1, total_amount: 1 });
  record("Cashier cannot write authoritative sale rows directly", isPermissionDenied(cashierSaleInsert),
    cashierSaleInsert ? cashierSaleInsert.code ?? cashierSaleInsert.message : "insert unexpectedly allowed");

  const { error: cashierProductInsert } = await cashier
    .from("product")
    .insert({ product_name: "RLS probe", variant: "n/a", recorded_quantity: 1, low_stock_level: 1 });
  record("Cashier cannot create products", isPermissionDenied(cashierProductInsert),
    cashierProductInsert ? cashierProductInsert.code ?? cashierProductInsert.message : "insert unexpectedly allowed");

  // ------------------------------------------------- inventory staff product
  const { data: createdProduct, error: inventoryInsertError } = await inventory
    .from("product")
    .insert({ product_name: "RLS probe product", brand_name: "Test", variant: "one", selling_price: "10.00", cost: "5.00", recorded_quantity: 5, low_stock_level: 2 })
    .select("product_id")
    .single();
  record("Inventory Staff can create a product (FR-013)", !inventoryInsertError, inventoryInsertError?.message ?? `id ${createdProduct?.product_id}`);

  const productId = createdProduct?.product_id;

  if (productId) {
    const { error: staffPriceError } = await inventory
      .from("product")
      .update({ selling_price: "99.00" })
      .eq("product_id", productId);
    record("Inventory Staff cannot change selling price (FR-015, BR-05)", Boolean(staffPriceError),
      staffPriceError ? (staffPriceError.code ?? staffPriceError.message) : "update unexpectedly allowed");

    const { error: staffNameError } = await inventory
      .from("product")
      .update({ product_name: "RLS probe renamed" })
      .eq("product_id", productId);
    record("Inventory Staff can edit non-price product fields", !staffNameError, staffNameError?.message ?? "update accepted");

    const { error: ownerPriceError } = await owner
      .from("product")
      .update({ selling_price: "12.50" })
      .eq("product_id", productId);
    record("Owner can change selling price", !ownerPriceError, ownerPriceError?.message ?? "update accepted");

    const { error: managerPriceError } = await manager
      .from("product")
      .update({ cost: "6.00" })
      .eq("product_id", productId);
    record("Manager can change cost", !managerPriceError, managerPriceError?.message ?? "update accepted");
  }

  // --------------------------------------------------------- chat isolation
  const { error: sessionError } = await cashier
    .from("chat_session")
    .insert({ user_id: null, started_at: new Date().toISOString(), session_title: "RLS probe conversation" })
    .select("session_id")
    .single();
  record("Cashier cannot open a chat session for someone else", isPermissionDenied(sessionError),
    sessionError ? sessionError.code ?? sessionError.message : "insert unexpectedly allowed");

  const cashierId = (await cashier.auth.getUser()).data.user?.id;
  const { data: ownSession, error: ownSessionError } = await cashier
    .from("chat_session")
    .insert({ user_id: cashierId, started_at: new Date().toISOString(), session_title: "RLS probe conversation" })
    .select("session_id")
    .single();
  record("Cashier can create its own chat session", !ownSessionError, ownSessionError?.message ?? `id ${ownSession?.session_id}`);

  if (ownSession?.session_id) {
    const { data: ownerSessions } = await owner.from("chat_session").select("session_id");
    record("Owner cannot read another user's conversation (RA-3)", (ownerSessions ?? []).length === 0,
      `${(ownerSessions ?? []).length} rows`);

    const { error: ownerMessageError } = await owner
      .from("chat_message")
      .insert({ session_id: ownSession.session_id, sender_type: "user", message_content: "probe", sent_at: new Date().toISOString() });
    record("Owner cannot post into another user's conversation", isPermissionDenied(ownerMessageError),
      ownerMessageError ? ownerMessageError.code ?? ownerMessageError.message : "insert unexpectedly allowed");

    const { data: cashierSessions } = await cashier.from("chat_session").select("session_id");
    record("Owner of a conversation still reads their own session", (cashierSessions ?? []).length === 1,
      `${(cashierSessions ?? []).length} rows`);
  }

  // --------------------------------------------------------- anonymous access
  const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: anonProducts, error: anonError } = await anon.from("product").select("product_id");
  record("anonymous requests cannot read products", Boolean(anonError) || (anonProducts ?? []).length === 0,
    anonError ? anonError.code ?? anonError.message : `${(anonProducts ?? []).length} rows`);

  // ---------------------------------------------------------------- cleanup
  if (productId) await admin.from("product").delete().eq("product_id", productId);
  if (ownSession?.session_id) {
    await admin.from("chat_message").delete().eq("session_id", ownSession.session_id);
    await admin.from("chat_session").delete().eq("session_id", ownSession.session_id);
  }
  const { count: leftoverProducts } = await admin.from("product").select("product_id", { count: "exact", head: true });
  record("probe data cleaned up", (leftoverProducts ?? 0) === 0, `${leftoverProducts ?? 0} product rows remain`);

  const failures = results.filter((entry) => !entry.ok);
  console.log(`\n${results.length - failures.length}/${results.length} checks passed.`);
  if (failures.length) {
    console.log("Failures:");
    for (const failure of failures) console.log(` - ${failure.name}: ${failure.detail}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Verification aborted:", error.message);
  process.exit(1);
});

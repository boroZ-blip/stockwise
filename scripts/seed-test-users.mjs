#!/usr/bin/env node
/**
 * Provision fictional Stockwise test accounts (Owner, Manager, Cashier,
 * Inventory Staff) through the Supabase Auth admin API.
 *
 * Requires (see .env.example):
 *   NEXT_PUBLIC_SUPABASE_URL      project URL
 *   SUPABASE_SERVICE_ROLE_KEY     service-role key (server-side only; never ship to the browser)
 *   SEED_TEST_USER_PASSWORD       password for the fictional accounts
 *
 * Usage:  node scripts/seed-test-users.mjs [--cleanup]
 *
 * The password is read from the environment and never printed. Emails use the
 * reserved .test domain so no real mailbox can be targeted.
 */
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    process.env[key] = rawValue.replace(/^["']|["']$/g, "");
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.SEED_TEST_USER_PASSWORD;

if (!url || !serviceRoleKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. See .env.example.");
  process.exit(1);
}

const cleanup = process.argv.includes("--cleanup");

const ACCOUNTS = [
  { email: "owner@stockwise.test", fullName: "Avery Owner", username: "avery.owner", role: "Owner" },
  { email: "manager@stockwise.test", fullName: "Morgan Manager", username: "morgan.manager", role: "Manager" },
  { email: "cashier@stockwise.test", fullName: "Casey Cashier", username: "casey.cashier", role: "Cashier" },
  { email: "inventory@stockwise.test", fullName: "Indigo Inventory", username: "indigo.inventory", role: "Inventory Staff" },
];

const admin = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function listSeedUsers() {
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (error) throw error;
  const emails = new Set(ACCOUNTS.map((account) => account.email));
  return data.users.filter((user) => user.email && emails.has(user.email));
}

async function cleanupAccounts() {
  const users = await listSeedUsers();
  for (const user of users) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
    console.log(`removed auth user ${user.email}`);
  }
  console.log(`Cleanup complete: ${users.length} test account(s) removed.`);
}

async function seedAccounts() {
  if (!password || password.length < 12) {
    console.error("SEED_TEST_USER_PASSWORD must be set to at least 12 characters. It is never logged.");
    process.exit(1);
  }

  const { data: roles, error: roleError } = await admin.from("role").select("role_id, role_name");
  if (roleError) throw roleError;
  const roleIds = new Map(roles.map((role) => [role.role_name, role.role_id]));

  for (const account of ACCOUNTS) {
    const roleId = roleIds.get(account.role);
    if (!roleId) throw new Error(`Role "${account.role}" is missing. Apply the reference-data migration first.`);

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: account.email,
      password,
      email_confirm: true,
      app_metadata: { stockwise_test_account: true },
    });

    let userId = created?.user?.id;

    if (createError) {
      const existing = await listSeedUsers();
      const match = existing.find((user) => user.email === account.email);
      if (!match) throw createError;
      userId = match.id;
      console.log(`auth user already exists: ${account.email}`);
    }

    const { error: upsertError } = await admin.from("user_account").upsert(
      {
        user_id: userId,
        full_name: account.fullName,
        username: account.username,
        email: account.email,
        status: "active",
        role_id: roleId,
      },
      { onConflict: "user_id" },
    );
    if (upsertError) throw upsertError;

    console.log(`provisioned ${account.role.padEnd(15)} ${account.email}`);
  }

  console.log("Done. Passwords are not printed or stored in the repository.");
}

(cleanup ? cleanupAccounts() : seedAccounts()).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

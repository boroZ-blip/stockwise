# Stockwise — RLS Policy Report

**Migration:** `20261204130400_rls_policies.sql` (+ helpers in
`20261204130200_functions_and_guards.sql`)
**Posture:** deny by default — RLS is enabled on all 20 tables and a table with
no policy for an operation refuses that operation for every client role.

---

## 1. Helper functions (SECURITY DEFINER, STABLE)

All helpers derive identity from `auth.uid()` only. They are `SECURITY DEFINER`
so a policy can read `user_account`/`role`/`chat_session` without recursing
through those tables' own policies. `EXECUTE` is revoked from `public` and granted
only to `authenticated`.

| Function | Returns | Used by |
| --- | --- | --- |
| `current_app_role()` | role name of the signed-in **active** account, else NULL | all helpers |
| `is_active_account()` | boolean | reference lists, product, movements, counts |
| `is_owner_or_manager()` | boolean | approvals, refunds, corrections, cancellations, audit, account management |
| `can_manage_products()` | Owner / Manager / Inventory Staff | product writes |
| `can_read_sale(bigint)` | Owner/Manager, or the Cashier who recorded the sale | sale and its children |
| `owns_chat_session(bigint)` | session belongs to `auth.uid()` and account is active | chat messages |

Because every helper requires `status = 'active'`, deactivating an account
(FR-009) removes data access even while a JWT is still valid.

## 2. Policy matrix

| Table | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| `role` | active account | — | — | — |
| `payment_method` | active account | — | — | — |
| `user_account` | self, or Owner/Manager | — | Owner/Manager | — |
| `user_device` | self, or Owner/Manager | self | self, or Owner/Manager | — |
| `product` | active account | Owner/Manager/Inventory Staff | Owner/Manager/Inventory Staff | — |
| `sale` | `can_read_sale` | — | — | — |
| `sale_line_item` | via parent sale | — | — | — |
| `receipt` | via parent sale | — | — | — |
| `payment` | via parent sale | — | — | — |
| `stock_movement` | active account | — | — | — |
| `inventory_count` | active account | — | — | — |
| `count_line` | active account | — | — | — |
| `inventory_adjustment` | Owner/Manager | — | — | — |
| `return_refund` | Owner/Manager | — | — | — |
| `correction` | Owner/Manager | — | — | — |
| `cancellation` | Owner/Manager | — | — | — |
| `authorization` | Owner/Manager | — | — | — |
| `audit_log` | Owner/Manager | — | — (trigger blocks) | — (trigger blocks) |
| `chat_session` | own only | own only | own only | — (Q-M open) |
| `chat_message` | own session | own session | — | — |

`anon` holds **no** table privileges at all: `revoke all ... from anon` is
explicit, so an unauthenticated request fails with `42501` rather than returning
an empty list.

## 3. Why the write surface is closed

Business writes (sale, sale lines, payment, receipt, stock movement, count,
adjustment, return/refund, correction, cancellation, authorization, audit entry)
have **no** client-facing INSERT/UPDATE policies. Part C §12 requires the POS
workflow to be atomic across six tables; a browser performing a sequence of
independent writes can leave half a transaction behind. Those writes will be one
`SECURITY DEFINER` function per operation in Phase 2, which is also where the
audit row must be written in the same transaction.

`product` and `user_device` are the only tables with client write policies in
Phase 1, because they are single-row maintenance operations with no
cross-table invariants.

## 4. Guards that RLS cannot express

| Rule | Reason RLS is insufficient | Guard |
| --- | --- | --- |
| FR-015 / BR-05 — staff may not change price or cost | RLS is row-level; the restriction is column-level | `product_price_change_guard` trigger (error `42501`) |
| No self role escalation | An UPDATE policy cannot compare old/new role values per caller | `user_account_role_guard` trigger |
| Audit trail is append-only (FR-096/FR-097) | A DELETE/UPDATE could be granted by a future policy | `audit_log_append_only` trigger |

## 5. Verification results (live project)

`node scripts/verify-phase1.mjs` — **32/32 checks passed** against
`jeqjkmeqailzmqngqqln`. Highlights:

| Check | Observed |
| --- | --- |
| Owner reads all 4 account rows | 4 rows |
| Cashier reads only its own account row | 1 row |
| Cashier audit-log visibility | 0 rows, no error |
| Cashier return/refund visibility | 0 rows |
| Cashier approval visibility | 0 rows |
| Cashier direct `sale` insert | rejected `42501` |
| Cashier `product` insert | rejected `42501` |
| Inventory Staff product create | accepted (id assigned) |
| Inventory Staff price change | rejected `42501` (trigger) |
| Inventory Staff non-price edit | accepted |
| Owner price change / Manager cost change | accepted |
| Cashier opening a chat session for another user | rejected `42501` |
| Owner reading another user's conversation | 0 rows |
| Owner posting into another user's conversation | rejected `42501` |
| Conversation owner reading own session | 1 row |
| Anonymous product read | rejected `42501` |
| Probe rows cleaned up | 0 rows remain |

The probe data (one product, one chat session) was removed with the service-role
client after the run; the project contains no leftover test records.

## 6. Deliberate gaps and open decisions

| Item | Status | Reason |
| --- | --- | --- |
| Chat conversation deletion | **Not implemented** | Q-M (soft vs hard deletion) is unresolved. The approved right "the owner may delete their own conversation" is therefore not yet available; adding a DELETE policy would silently choose hard deletion |
| Deactivated-account matrix | Partially verified | Verified through code paths; no deactivated test account exists in Phase 1, so the transition itself was not exercised live |
| Manager granting Owner role | Blocked by trigger, but policy detail open | Only an Owner may assign Owner, which is a Phase 1 security control, not an RDR rule |
| Cashier sale scope | Provisional | Narrow reading of FR-017; owner confirmation requested |
| Inventory Staff reading sale lines | Allowed through `can_read_sale` only for sales they recorded (staff cannot record sales) → effectively no access | Flagged for Phase 2 review |
| Row-count limits / rate limiting | Not implemented | Application-layer concern, out of Phase 1 scope |

## 7. How to re-run

```bash
node scripts/verify-phase1.mjs     # requires .env.local with project values
```

The script signs in as each seeded role, exercises the matrix above, and exits
non-zero if any expectation fails.

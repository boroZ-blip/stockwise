# POS-2 — Owner Approval Register

**Status: ALL TEN DECISIONS APPROVED BY OWNER (Option A each).** Recorded by the owner at POS-2 implementation authorization. The implementation follows exactly these approved options; any future change requires a new owner decision and a forward-fix migration, never a silent substitution.

**How to use this register:** reply with decisions per ID (e.g. "POS2-QK: Option A approved"). The POS-2 design document (`POS_2_BUSINESS_RULES_AND_IMPLEMENTATION_DESIGN.md`) is written so that each approved option drops into the transaction design without restructuring it.

---

## Decisions

### POS2-QK — One payment or split payments?
- **Question:** May one sale hold multiple `payment` records (split tender), or exactly one?
- **Options:** A) Exactly one payment per sale (current `payment.sale_id` UNIQUE, no migration). B) Multiple payments per sale (migration: drop UNIQUE; RPC accepts a payment array; reporting aggregates by method).
- **Recommended:** **Option A** (matches FR-058/FR-060 singular wording, REL-26 as drawn, zero migration).
- **Main consequence (if B):** multi-payment UI, payment-summary aggregation changes, ERD/UML 1:1 wording must be revised.
- **Blocks POS-2?** Yes for the RPC payment shape — but approving A (status quo) unblocks immediately.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-QL — Cash and e-wallet payment field requirements?
- **Question:** Which of `provider_name`, `reference_number`, `account_name`, `account_number` are required (or applicable) per payment method?
- **Options:** A) All four Optional for e-wallet, Not applicable for cash; never hard-required (see design §5 matrix). B) Owner-specified per-method required set (e.g. e-wallet `reference_number` required).
- **Recommended:** **Option A** — the only option that cannot fabricate a business rule; any later tightening is a one-line RPC validation change.
- **Main consequence:** determines payment-form validation and what the RPC rejects.
- **Blocks POS-2?** Payment-form validation only; the transaction core (method + amounts) is independent.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-P2 — Duplicate payment-method references (`sale.payment_method_id` vs `payment.payment_method_id`)?
- **Question:** Both columns are NOT NULL with no equality rule. Keep both, or remove one?
- **Options:** A) Keep both; the sale RPC writes the same validated value to both (equality enforced in one transaction). B) Migration to drop one column. C) Relax one to NULL.
- **Recommended:** **Option A** — zero schema/data risk; keeps the owner's future cleanup open.
- **Main consequence:** none for implementation under A; B/C need a migration + ERD update.
- **Blocks POS-2?** No, if A is approved.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-P3 — Cash change and underpayment handling?
- **Question:** Change is an approved display-only derivation (`amount_received − amount_charged`). May the system *reject* a sale when tendered < charged, or show a negative change?
- **Options:** A) Display-only; no rejection rule (RPC validates amounts numerically only). B) New business rule: reject underpayment (requires explicit approval as a new rule — no source supports it today).
- **Recommended:** **Option A** — preserves the approved P-3 distinction; inventing a rejection would be a new rule.
- **Main consequence:** receipt/result display copy; no schema impact either way.
- **Blocks POS-2?** No (transaction core unaffected).
- **Approval status:** **Approved by Owner (Option A).**

### POS2-U1 — Stock movement sign convention (M3 U-1)?
- **Question:** Does `stock_movement.quantity` store a signed delta, or a magnitude with direction implied by type?
- **Options:** A) Signed delta: received +n; sale/damaged/missing −n; adjustment signed by direction. Deduction is `recorded_quantity + quantity`. B) Always-positive magnitude; direction derived from `movement_type` (adjustment direction has no representation — would need an invented convention).
- **Recommended:** **Option A** — the only convention under which all five existing types, including adjustment, are representable without inventing fields.
- **Main consequence:** governs every future movement write and the M3 history interpretation; zero migration under either option.
- **Blocks POS-2?** **Yes — hard blocker** for the movement + deduction inserts.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-AUDREF — Sale audit reference format?
- **Question:** `audit_log.action_ref` for sales has no sourced format (ERD G-7).
- **Options:** A) `sale:<sale_id>` (mirrors approved D-12 `product:<id>`); `action_type` = `'Sale Recorded'` (mirrors D-9 labels). B) Free-text label only (no stable link). C) Store the sale total/name (goes stale, loses the link).
- **Recommended:** **Option A.**
- **Main consequence:** a string constant in the RPC; declining A only changes that constant via forward fix.
- **Blocks POS-2?** No (approve alongside the RPC for cleanliness).
- **Approval status:** **Approved by Owner (Option A).**

### POS2-VIS — Cashier sales visibility?
- **Question:** `can_read_sale` provisionally lets a Cashier read only their own sales (FR-017 scope unnamed). Own-only, all-sales, or a restricted summary of others' sales?
- **Options:** A) Own-only (status quo). B) All sales readable. C) Masked summary RPC for other sales (new migration + report design).
- **Recommended:** **Option A** for POS-2 (status quo; confirming Cashier can still read their own receipt).
- **Main consequence:** scopes future sales-history and daily-total reports (FR-059/FR-082).
- **Blocks POS-2?** No for the transaction; yes for history/reporting top surfaces.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-IDEM — Sale idempotency key + request fingerprint?
- **Question:** No idempotency mechanism exists (verified: no column, no key). A network retry or double-submit could create two authoritative sales. Approve a database-enforced key + fingerprint?
- **Options:** A) Migration adds `sale.client_reference text` (partial unique index) + `sale.request_fingerprint text`; RPC enforces uniqueness, returns the original result on identical retry, rejects a reused key with a different payload, and never reserves a key for a rolled-back transaction. B) UI-only double-submit protection (duplicate risk on network retry accepted in writing).
- **Recommended:** **Option A** — satisfies FR-104 (no duplication) by construction.
- **Main consequence:** one additive migration (two columns + unique index); RPC savepoint/unique-violation handling.
- **Blocks POS-2?** **Yes** — the RPC contract and migration are written around it.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-PRICE — Stale-price confirmation behavior?
- **Question:** If a product's selling price changes after the cashier adds it to the cart but before confirmation, what happens? (Mandatory principle: never silently charge a total different from the reviewed one.)
- **Options:** A) Client submits each line's reviewed (captured) price; the RPC re-reads under row lock and rejects with a stale-price result (`40001`) if any price changed — cart intact, cashier re-reviews and confirms the new total. B) Quote-then-confirm: a first call returns current prices without writing; the cashier explicitly confirms the revised total; the sale RPC revalidates both price and stock before writing. C) D-11-style `updated_at` token per line (rejects on *any* product change, not only price).
- **Recommended:** **Option A** (price-specific rejection; no new function, no invented quote TTL; matches the M2 D-11 conflict precedent). Option C is an acceptable variant.
- **Main consequence:** Option B needs a second RPC surface and an expiry decision; A/C need the client to submit reviewed prices/tokens.
- **Blocks POS-2?** The confirmation UX + RPC validation only; the rest of the transaction is independent.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-DUPLINE — Duplicate product lines in one sale?
- **Question:** ERD G-22 / Q-G: "whether one sale may reference the same variant on two lines" — **no source addresses either; no unique constraint drawn.** May a sale contain two `sale_line_item` rows for the same `product_id`?
- **Options:** A) Merge: one line per product per sale (matches the POS-1 cart, which already merges duplicate adds). B) Distinct lines preserved as submitted (RPC aggregates per-product only for stock validation, deduction, and movements).
- **Recommended:** **Option A** (matches POS-1 behavior; simpler receipts/audit/fingerprint) — but "simpler" is not evidence; the ERD deliberately leaves it open.
- **Main consequence:** Option B requires the cart to support a "separate line" concept and changes receipt/audit line structure; either way, stock validation and deduction aggregate per product.
- **Blocks POS-2?** The line-insert and fingerprint sections only.
- **Approval status:** **Approved by Owner (Option A).**

### POS2-NEW — Any other newly discovered transaction decision?

*(Reserved: new decisions discovered during implementation planning should be added here with IDs POS2-N1, POS2-N2, … — none outstanding beyond the items above as of this refinement.)*

---

## R-1 and R-4 — NOT POS-2 decisions

Reinspection confirmed: R-1 (Staff lose `cost`/`supplier`) and R-4 (Staff keep `selling_price`) remain **open M2 read-projection approvals** (M2.2 §6: "must not be silently treated as approved"). They concern **Inventory Staff**, who cannot open `/pos` (no `sale.record`), so neither decision changes any POS-2 input, output, or permission. Cashier's read set — which POS-2 needs — is confirmed sufficient and unaffected. **They are not included above and do not block POS-2.** They must still be decided before the M2 read RPCs are treated as final.

## Approval record

| ID | Approved option | Recorded |
|---|---|---|
| POS2-QK | A — exactly one payment per sale | Approved by Owner |
| POS2-QL | A — e-wallet fields optional; N/A for cash | Approved by Owner |
| POS2-P2 | A — keep both refs; RPC enforces equality | Approved by Owner |
| POS2-P3 | A — change display-only | Approved by Owner |
| POS2-U1 | A — signed stock movement delta | Approved by Owner |
| POS2-AUDREF | A — `sale:<sale_id>`, `Sale Recorded` | Approved by Owner |
| POS2-VIS | A — Cashier reads own sales only | Approved by Owner |
| POS2-IDEM | A — DB-enforced key + fingerprint | Approved by Owner |
| POS2-PRICE | A — reject stale prices, cashier re-reviews | Approved by Owner |
| POS2-DUPLINE | A — merge duplicate product lines | Approved by Owner |

## Blocking summary (as of approval)

- **Hard blockers for implementation:** POS2-U1, POS2-IDEM (plus the M2 cutover sequence, which is a rollout dependency, not a decision).
- **Blockers for specific sections only:** POS2-QK (payment shape), POS2-QL (payment validation), POS2-DUPLINE (line insert/fingerprint), POS2-PRICE (confirmation UX).
- **Non-blocking (approve alongside):** POS2-P2, POS2-P3, POS2-AUDREF, POS2-VIS.
- **Rule for the implementer:** implement exactly the approved Option A per ID. Any deviation requires a new owner decision recorded here and a forward-fix migration.

*Design document: `POS_2_BUSINESS_RULES_AND_IMPLEMENTATION_DESIGN.md`. This register is a proposal document — it contains no approved decisions.*

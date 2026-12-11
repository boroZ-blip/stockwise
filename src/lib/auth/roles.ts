/**
 * Approved Stockwise roles and the permission set used by the application layer.
 *
 * Sources (approved documentation only):
 *  - RDR V1.1 Table 1.1 (intended users), section 3.1.2 FR-010..FR-022, BR-05,
 *    BR-06, BR-12, BR-13 — V1.1 revises FR-010, FR-011, FR-086 and BR-06 by
 *    decision D2-1 (Owner–Manager capability split). See
 *    implementation-planning/phase-2/RDR_V1_1_D2_1_OWNER_MANAGER_SPLIT.md.
 *  - ERD V1.1 §4.15 Role {Owner | Manager | Cashier | Inventory Staff}.
 *
 * D2-1: the Owner holds every capability, including financial visibility
 * (`finance.view`), user/role administration (`user.manage`) and audit records
 * (`audit.view`). The Manager keeps full day-to-day operational capability and
 * is denied exactly those three. PostgreSQL enforces the same boundaries
 * independently (cost projection, RLS policies, column guard), so these gates
 * are presentation only — see supabase/migrations/20261208100000_*.
 *
 * Anything the documentation does not define is recorded in PERMISSION_NOTES as
 * unresolved rather than guessed.
 */

export const ROLES = ["Owner", "Manager", "Cashier", "Inventory Staff"] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "product.view",
  "product.manage",
  "product.price.change",
  "stock.record",
  "stock.count",
  "inventory.adjust",
  "sale.record",
  "return.refund.record",
  "transaction.correct",
  "transaction.cancel",
  "report.view",
  "finance.view",
  "user.manage",
  "audit.view",
  "ai.chat.use",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Every capability the system implements (FR-010: the Owner holds them all). */
const OWNER: readonly Permission[] = [
  "product.view",
  "product.manage",
  "product.price.change",
  "stock.record",
  "stock.count",
  "inventory.adjust",
  "sale.record",
  "return.refund.record",
  "transaction.correct",
  "transaction.cancel",
  "report.view",
  "finance.view",
  "user.manage",
  "audit.view",
  "ai.chat.use",
];

/**
 * FR-011 (D2-1): full operational access, no financial visibility, no account
 * administration and no audit-record access.
 *
 * Deliberately absent: `finance.view` (product cost, margin, profitability),
 * `user.manage` (account status and role assignment) and `audit.view`
 * (audit trail and authorization records).
 */
const MANAGER: readonly Permission[] = [
  "product.view",
  "product.manage",
  "product.price.change",
  "stock.record",
  "stock.count",
  "inventory.adjust",
  "sale.record",
  "return.refund.record",
  "transaction.correct",
  "transaction.cancel",
  "report.view",
  "ai.chat.use",
];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // FR-010: full access, including administrative, financial and sensitive functions.
  Owner: OWNER,
  // FR-011 (D2-1): operational administration only.
  Manager: MANAGER,
  // FR-012: point-of-sale and sales recording, plus the information the task needs.
  Cashier: ["product.view", "sale.record", "ai.chat.use"],
  // FR-013: product records, stock movements, stock counting and monitoring.
  // FR-015 / BR-05: may not change selling price or cost without Owner/Manager authorization.
  "Inventory Staff": ["product.view", "product.manage", "stock.record", "stock.count", "ai.chat.use"],
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function permissionsFor(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/**
 * D2-1: who may read financial information — recorded product cost, profit
 * margin and business-wide profitability. Owner only.
 *
 * This mirrors the database: `list_products()` / `get_product()` return cost
 * only to an Owner, a non-Owner cost write is rejected (42501), and the
 * `authorization` / `audit_log` policies are Owner-only. Nothing here is the
 * security control; it exists so a screen can say why a figure is absent.
 */
export function canViewFinancials(role: Role | null | undefined): boolean {
  return can(role, "finance.view");
}

/**
 * Phase 1 (M-3): who may read general inventory movement / count history.
 *
 * This mirrors the allow-list enforced inside the `list_stock_movements()`,
 * `list_inventory_counts()` and `get_inventory_count()` SECURITY DEFINER RPCs
 * (Owner, Manager, Inventory Staff; Cashier 42501). It is a presentation
 * predicate only: the database denies Cashier regardless of what the UI
 * renders, so the screens can show the in-app restriction message instead of
 * a misleading "try again" error. No role's permissions are changed.
 */
export function canReadInventoryHistory(role: Role | null | undefined): boolean {
  return role === "Owner" || role === "Manager" || role === "Inventory Staff";
}

/**
 * Decisions the authoritative documents do not settle. They are deliberately
 * left open in Phase 1 and must be answered by the project owner.
 */
export const PERMISSION_NOTES: ReadonlyArray<{ area: string; status: "unresolved" | "confirmed"; note: string }> = [
  {
    area: "Report access for Cashier / Inventory Staff",
    status: "unresolved",
    note: "RDR Table 1.1 gives reporting to the Owner and, where appointed, the Manager. Whether staff may view any report is not defined, so report.view is Owner/Manager only.",
  },
  {
    area: "Sales visibility for Cashier",
    status: "unresolved",
    note: "FR-017 restricts staff to what the task requires but names no scope. Phase 1 allows a Cashier to read only sales they recorded (sale.recorded_by = auth.uid()). Confirm whether a Cashier may see other cashiers' sales.",
  },
  {
    area: "Manager vs Owner difference",
    status: "confirmed",
    note: "Q-E / App D-2 resolved by decision D2-1 (Phase 2, RDR V1.1): the Owner keeps full access including product cost, margins, user/role administration and audit records; the Manager keeps operational access (all sales and receipts, daily summaries, products, suppliers, inventory, operational reports and operational AI) and is denied finance.view, user.manage and audit.view. Enforced by RLS projections and policies, not by the UI.",
  },
  {
    area: "Cancellation by expressly authorized staff",
    status: "unresolved",
    note: "BR-12 allows cancellations by Owner, Manager, or staff expressly authorized by the Owner. No mechanism for recording that delegation exists, so transaction.cancel is Owner/Manager only.",
  },
  {
    area: "Chat history access",
    status: "confirmed",
    note: "RA-3: only the conversation owner may read a conversation; there is no Owner/Manager inspection right. Enforced by RLS on chat_session/chat_message.",
  },
];

export type NavTab = {
  /** Label drawn under the icon in the Figma `Bottom Navigation`. */
  label: string;
  href: string;
  /** Name used in access-restriction copy. */
  section: string;
  /** null for sections every authenticated role may open (Dashboard, More). */
  permission: Permission | null;
};

/**
 * The approved five-tab bottom navigation (project owner decision, Phase 1.5).
 *
 * The same five tabs are rendered for every authenticated role, in this order.
 * No tab is removed, hidden, filtered or reordered by role. What changes is the
 * destination: a section the role may not use renders the in-app restriction
 * message, while the server gate and RLS keep the underlying data closed.
 */
export const NAV_TABS = [
  { label: "Dashboard", href: "/dashboard", section: "Dashboard", permission: null },
  { label: "Inventory", href: "/inventory", section: "Inventory", permission: "product.view" },
  { label: "POS", href: "/pos", section: "Point of Sale", permission: "sale.record" },
  { label: "Reports", href: "/reports", section: "Reports", permission: "report.view" },
  { label: "More", href: "/more", section: "More", permission: null },
] as const satisfies readonly NavTab[];

/** Whether the role may open a tab's section. Visibility itself is never role-based. */
export function canAccessTab(role: Role, tab: NavTab): boolean {
  return tab.permission === null || can(role, tab.permission);
}

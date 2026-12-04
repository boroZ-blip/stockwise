/**
 * Approved Stockwise roles and the permission set used by the application layer.
 *
 * Sources (approved documentation only):
 *  - RDR V1.0 Table 1.1 (intended users), section 3.1.2 FR-010..FR-022, BR-05,
 *    BR-06, BR-12, BR-13.
 *  - ERD V1.1 §4.15 Role {Owner | Manager | Cashier | Inventory Staff}.
 *
 * Anything the documentation does not define is recorded in PERMISSION_NOTES as
 * unresolved rather than guessed. PostgreSQL RLS enforces the same boundaries
 * independently; see supabase/migrations.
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
  "user.manage",
  "audit.view",
  "ai.chat.use",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const OWNER_MANAGER: readonly Permission[] = [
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
  "user.manage",
  "audit.view",
  "ai.chat.use",
];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  // FR-010..FR-012: full access, including administrative and sensitive functions.
  Owner: OWNER_MANAGER,
  // FR-011 / BR-06: full access to administrative and sensitive functions when appointed.
  Manager: OWNER_MANAGER,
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
    status: "unresolved",
    note: "Q-E / App D-2: the Owner/Manager scope difference is open. BR-06 treats both as approvers, so Phase 1 grants identical permissions and flags the overlap.",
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

export type NavItem = {
  label: string;
  href: string;
  description: string;
  permission: Permission;
  /** Phase 1 ships the shell only; planned modules are clearly marked. */
  planned: boolean;
};

const NAV_CATALOGUE: readonly NavItem[] = [
  { label: "Point of sale", href: "/pos", description: "Record a sale and take payment", permission: "sale.record", planned: true },
  { label: "Products", href: "/products", description: "Products, variants and prices", permission: "product.view", planned: true },
  { label: "Stock movements", href: "/stock-movements", description: "Received, damaged, missing and adjusted stock", permission: "stock.record", planned: true },
  { label: "Stock counts", href: "/inventory-counts", description: "Count sessions and discrepancies", permission: "stock.count", planned: true },
  { label: "Approvals", href: "/approvals", description: "Sensitive actions awaiting authorization", permission: "inventory.adjust", planned: true },
  { label: "Reports", href: "/reports", description: "Inventory, daily sales and best sellers", permission: "report.view", planned: true },
  { label: "Users", href: "/settings/users", description: "Accounts, roles and deactivation", permission: "user.manage", planned: true },
  { label: "Audit log", href: "/audit-log", description: "Who performed or authorized each action", permission: "audit.view", planned: true },
  { label: "AI assistant", href: "/assistant", description: "Chat guidance and proposed sales", permission: "ai.chat.use", planned: true },
];

export function navigationFor(role: Role): NavItem[] {
  return NAV_CATALOGUE.filter((item) => can(role, item.permission));
}

/** Up to four destinations shown in the mobile bottom bar. */
export function primaryNavigationFor(role: Role): NavItem[] {
  return navigationFor(role).slice(0, 4);
}

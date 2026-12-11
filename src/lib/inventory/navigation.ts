import { can, canReadInventoryHistory, type Role } from "@/lib/auth/roles";

export type InventoryActionLink = {
  href: string;
  /** Full label, used where there is room for it. */
  label: string;
  /** Short label for the compact action grid (SW-UIX-08). */
  shortLabel: string;
};

/**
 * The secondary inventory actions a role may actually use (SW-UIX-02).
 *
 * Presentation only. The routes keep their own server gates and the database
 * keeps its RPC and RLS checks; this function only decides which entry points
 * are worth showing, so a Cashier is never offered Record Stock, Movement
 * History or Inventory Count — none of which their permission set includes.
 *
 * Movement history follows the same Owner/Manager/Inventory Staff allow-list as
 * `canReadInventoryHistory()`, because `list_stock_movements()` denies a
 * Cashier regardless of what the screen renders.
 */
export function inventoryActionLinks(role: Role): InventoryActionLink[] {
  const links: InventoryActionLink[] = [];

  if (can(role, "stock.record")) {
    links.push({
      href: "/inventory/movements/new",
      label: "Record Stock",
      shortLabel: "Record stock",
    });
  }
  if (canReadInventoryHistory(role)) {
    links.push({
      href: "/inventory/movements",
      label: "View stock movement history",
      shortLabel: "History",
    });
  }
  if (can(role, "stock.count")) {
    links.push({ href: "/inventory/count", label: "Inventory Count", shortLabel: "Count" });
  }
  if (can(role, "return.refund.record")) {
    links.push({
      href: "/inventory/quarantine",
      label: "Quarantined Stock",
      shortLabel: "Quarantine",
    });
  }

  return links;
}

/**
 * Phase 3.1 reversal-approval queue model.
 * Pure parsing of `list_pending_reversals()`; the RPC scopes rows by role.
 */

export type PendingReversal = {
  authorizationId: string;
  kind: string;
  saleId: string | null;
  status: string;
  requestedBy: string;
  requestedByUsername: string;
  requestDatetime: string | null;
  decisionDatetime: string | null;
  requestReason: string | null;
};

function id(value: unknown): string | null {
  if (typeof value === "number" || typeof value === "string") return String(value);
  return null;
}

export function parsePendingRequest(value: unknown): PendingReversal | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const authorizationId = id(row.authorization_id);
  if (!authorizationId) return null;
  if (typeof row.kind !== "string" || row.kind.trim() === "") return null;
  if (typeof row.status !== "string" || row.status.trim() === "") return null;
  return {
    authorizationId,
    kind: row.kind,
    saleId: id(row.sale_id),
    status: row.status,
    requestedBy: typeof row.requested_by === "string" ? row.requested_by : "",
    requestedByUsername: typeof row.requested_by_username === "string" ? row.requested_by_username : "—",
    requestDatetime: typeof row.request_datetime === "string" ? row.request_datetime : null,
    decisionDatetime: typeof row.decision_datetime === "string" ? row.decision_datetime : null,
    requestReason: typeof row.request_reason === "string" ? row.request_reason : null,
  };
}

export function parsePendingRequests(value: unknown): PendingReversal[] | null {
  if (!Array.isArray(value)) return null;
  const requests: PendingReversal[] = [];
  for (const row of value) {
    const parsed = parsePendingRequest(row);
    if (!parsed) return null;
    requests.push(parsed);
  }
  return requests;
}

"use client";

import { useActionState } from "react";

import { grantAction, revokeAction, type AuthorityActionState } from "./actions";
import type { GrantView } from "@/lib/reversals/model";

type Props = {
  grants: GrantView[];
  users: Array<{ userId: string; username: string; role: string }>;
};

const IDLE: AuthorityActionState = { status: "idle" };

/**
 * Phase 3 delegated authority screen (FR-070, D3-2, O-5).
 * Owner only. Renders the live grants returned by the server page.
 */
export function AuthorityClient({ grants, users }: Props) {
  const [grantState, grantFormAction, grantPending] = useActionState(grantAction, IDLE);
  const [revokeState, revokeFormAction, revokePending] = useActionState(revokeAction, IDLE);

  return (
    <div className="space-y-6">
      <form action={grantFormAction} className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base font-semibold">Grant delegated authority</h2>
        <p className="text-sm text-body">
          Grants are scoped to one action, expire within 24 hours, and can be revoked at any time.
        </p>
        <label className="block text-sm">
          User
          <select name="userId" required className="mt-1 w-full rounded-lg border border-line px-3 py-2">
            {users.map((u) => (
              <option key={u.userId} value={u.userId}>
                {u.username} ({u.role})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Scope
          <select name="scope" required className="mt-1 w-full rounded-lg border border-line px-3 py-2">
            <option value="return">Return</option>
            <option value="refund">Refund</option>
            <option value="cancellation">Cancellation</option>
            <option value="correction">Correction</option>
          </select>
        </label>
        <label className="block text-sm">
          Expires within 24 hours
          <input
            name="expiresAt"
            type="datetime-local"
            required
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Note (optional)
          <input name="note" type="text" maxLength={500} className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
        </label>
        {grantState.status !== "idle" ? (
          <p className="text-sm" role="status">{grantState.message}</p>
        ) : null}
        <button
          type="submit"
          disabled={grantPending}
          className="min-h-[54px] w-full rounded-xl border border-brand bg-brand px-4 text-base font-semibold text-white disabled:opacity-50"
        >
          {grantPending ? "Recording…" : "Grant"}
        </button>
      </form>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">Live and past grants</h2>
        {grants.length === 0 ? (
          <p className="text-sm text-body">No grants recorded.</p>
        ) : (
          <ul className="space-y-2">
            {grants.map((g) => (
              <li key={g.grantId} className="rounded-xl border border-line bg-surface p-3 text-sm">
                <span className="font-semibold">{g.username}</span> — {g.actionScope}
                <span className="block text-body">
                  Expires {new Date(g.expiresAt).toLocaleString()}
                  {g.revokedAt ? ` · Revoked ${new Date(g.revokedAt).toLocaleString()}` : " · Active"}
                </span>
                {!g.revokedAt ? (
                  <form action={revokeFormAction} className="mt-2">
                    <input type="hidden" name="grantId" value={g.grantId} />
                    <button
                      type="submit"
                      disabled={revokePending}
                      className="rounded-lg border border-line px-3 py-2 text-sm font-semibold disabled:opacity-50"
                    >
                      Revoke
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {revokeState.status !== "idle" ? (
          <p className="text-sm" role="status">{revokeState.message}</p>
        ) : null}
      </section>
    </div>
  );
}

"use client";

import { useActionState } from "react";

import type { UserActionState } from "@/app/more/users/actions";
import { updateUserAccess } from "@/app/more/users/actions";
import { ROLES } from "@/lib/auth/roles";

export type ManagedUser = {
  userId: string;
  fullName: string;
  username: string;
  email: string;
  status: string;
  role: string;
};

/**
 * The identifier values for one account row (SW-UIX-05).
 *
 * The current accounts use the email address as the username, so printing both
 * repeated the same string twice. An identical value appears once; a different
 * username and email both appear, username first.
 */
export function userIdentifierParts(
  user: Pick<ManagedUser, "username" | "email">,
): string[] {
  const username = user.username.trim();
  const email = user.email.trim();
  if (username === "") return email === "" ? [] : [email];
  if (email === "" || username === email) return [username];
  return [username, email];
}

/**
 * M02 — user management (manage leg of FR-022).
 *
 * List + deactivate/reactivate + role change. No account creation form is
 * offered in this phase (deferred). The trigger guards role changes; this
 * form confirms the target account and keeps controls for the current row.
 */
export function UserManagementForm({
  users,
  selfUserId,
}: {
  users: ManagedUser[];
  selfUserId: string;
}) {
  const [state, formAction, isPending] = useActionState(updateUserAccess, {
    status: "idle",
  } satisfies UserActionState);

  if (users.length === 0) {
    return (
      <section className="rounded-xl border border-line bg-surface p-4">
        <h2 className="text-base font-semibold leading-6 text-ink">No accounts</h2>
        <p className="mt-2 text-sm leading-relaxed text-body">
          No managed accounts could be loaded. Check the connection and try again.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      {state.message ? (
        <section role="alert" className="rounded-xl border border-line bg-surface p-4">
          <p className="text-sm leading-relaxed text-body">{state.message}</p>
        </section>
      ) : null}

      {users.map((user) => {
        const isSelf = user.userId === selfUserId;
        const summary = [
          ...userIdentifierParts(user),
          user.role,
          user.status === "active" ? "Active" : "Deactivated",
          ...(isSelf ? ["You"] : []),
        ].join(" • ");
        return (
          <section
            key={user.userId}
            aria-label={`User ${user.fullName}`}
            className="rounded-xl border border-line bg-surface p-4"
          >
            <p className="text-base font-semibold leading-5 text-ink">{user.fullName}</p>
            <p className="mt-0.5 text-sm leading-5 text-body">{summary}</p>
            <form action={formAction} className="mt-3 space-y-3">
              <input type="hidden" name="userId" value={user.userId} />
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor={`status-${user.userId}`}
                  className="text-sm font-medium text-ink"
                >
                  Status
                </label>
                <select
                  id={`status-${user.userId}`}
                  name="status"
                  defaultValue={user.status}
                  disabled={isSelf}
                  className="min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink disabled:opacity-60"
                >
                  <option value="active">Active</option>
                  <option value="deactivated">Deactivated</option>
                </select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`role-${user.userId}`} className="text-sm font-medium text-ink">
                  Role
                </label>
                <select
                  id={`role-${user.userId}`}
                  name="role"
                  defaultValue={user.role}
                  disabled={isSelf}
                  className="min-h-[48px] rounded-xl border border-line bg-surface px-3 text-base text-ink disabled:opacity-60"
                >
                  {ROLES.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
              {isSelf ? (
                <p className="text-sm leading-relaxed text-body">
                  You cannot change your own access from here.
                </p>
              ) : (
                <button
                  type="submit"
                  disabled={isPending}
                  className="min-h-[48px] w-full rounded-xl bg-brand px-4 text-base font-semibold text-white disabled:opacity-60"
                >
                  {isPending ? "Saving…" : "Update access"}
                </button>
              )}
            </form>
          </section>
        );
      })}

      <p className="text-sm leading-relaxed text-body">
        New accounts are not created on this screen — account provisioning is
        deferred to a separate decision.
      </p>
    </div>
  );
}

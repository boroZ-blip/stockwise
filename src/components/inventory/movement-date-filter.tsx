"use client";

import { useState } from "react";

/**
 * Business-date filter for the movement history (Wave 6, 6B-5).
 *
 * Deliberately not a `<form>`: the movement history is a read-only screen, and
 * the Wave 2 invariant that it renders no form and no submit button is kept.
 * The filter only builds a URL, so it has no write path either way.
 *
 * Dates are Philippine calendar dates (`YYYY-MM-DD`); the server converts them to
 * the Asia/Manila day boundaries before filtering.
 */
export function MovementDateFilter({
  fromKey,
  toKey,
}: {
  fromKey: string | null;
  toKey: string | null;
}) {
  const [from, setFrom] = useState(fromKey ?? "");
  const [to, setTo] = useState(toKey ?? "");

  /**
   * A plain navigation, not `useRouter`: this page is fully server-rendered and
   * the filter is the only interactive part, so the smallest dependency is a URL.
   */
  const go = (nextFrom: string, nextTo: string) => {
    const params = new URLSearchParams();
    if (nextFrom.trim() !== "") params.set("from", nextFrom.trim());
    if (nextTo.trim() !== "") params.set("to", nextTo.trim());
    const query = params.toString();
    const url = query === "" ? "/inventory/movements" : `/inventory/movements?${query}`;
    window.location.assign(url);
  };

  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
      <div>
        <label htmlFor="movements-from" className="text-sm font-medium leading-5 text-body">
          From
        </label>
        <input
          id="movements-from"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
        />
      </div>
      <div>
        <label htmlFor="movements-to" className="text-sm font-medium leading-5 text-body">
          To
        </label>
        <input
          id="movements-to"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          className="mt-1 min-h-[48px] w-full rounded-xl border border-line bg-surface px-3 text-base text-ink"
        />
      </div>
      <button
        type="button"
        onClick={() => go(from, to)}
        className="min-h-[48px] rounded-xl border border-brand bg-surface px-4 text-base font-semibold text-brand"
      >
        Apply
      </button>
      <button
        type="button"
        onClick={() => {
          setFrom("");
          setTo("");
          go("", "");
        }}
        className="min-h-[48px] rounded-xl border border-line bg-surface px-4 text-base font-semibold text-ink"
      >
        Clear
      </button>
    </div>
  );
}

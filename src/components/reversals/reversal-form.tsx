"use client";

import { startTransition, useActionState, useState, type FormEvent, type ReactNode } from "react";

import { submitReversal } from "@/app/reports/sales/[saleId]/reversal-actions";
import { AlertBanner } from "@/components/ui/alert-banner";
import { buttonClasses } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/section-heading";
import { Select } from "@/components/ui/select";
import { formatPeso } from "@/lib/inventory/model";
import type { SaleLineView } from "@/lib/reversals/model";
import { plural } from "@/lib/plural";

type Props = {
  saleId: string;
  lines: SaleLineView[];
  refundableRemaining: number;
  paymentMethodId: number;
  refundMethodOptions: Array<{ id: number; name: string }>;
  canCancel: boolean;
  /** True for delegated staff who may request (not record) controlled actions. */
  showRequestButton?: boolean;
};

type LineState = {
  checked: boolean;
  quantity: number;
  disposition: "restock" | "quarantine" | "damaged";
};

type Kind = "return" | "cancellation" | "correction";

const KIND_LABEL: Record<Kind, string> = {
  return: "Return",
  cancellation: "Cancellation",
  correction: "Correction",
};

const KIND_HELPER: Record<Kind, string> = {
  return: "Send part of the sale back. The original sale is kept.",
  cancellation: "Cancel the whole sale and reverse the money.",
  correction: "Correct a quantity or reference. Money is not rewritten.",
};

const DISPOSITION_LABEL: Record<LineState["disposition"], string> = {
  quarantine: "quarantine",
  restock: "sellable stock",
  damaged: "damaged stock",
};

const FIELD_LABEL = "block text-sm font-medium leading-5 text-ink";
const FIELD_HELPER = "mt-0.5 text-xs leading-4 text-muted";
const FIELD_INPUT = "mt-1 h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink";

/** One named section of the form: card-size heading, then its fields. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <SectionHeading size="card">{title}</SectionHeading>
      {children}
    </section>
  );
}

function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

/**
 * Phase 3 reversal form (FR-066–072).
 *
 * Every line value lives in React state, so the submitted payload is always
 * the value the user sees. (An earlier version read the inputs from the DOM
 * during render, which submitted stale quantities.)
 *
 * Two submit buttons differ only by `intent`; one server action decides the
 * path, so a click can never race a state change.
 *
 * SW-UIX-37 changed presentation only: one label scale (section 16 semibold,
 * field 14 medium, helper 12), one money format (`formatPeso`), and a summary
 * block that states what will be recorded before it is submitted. Validation
 * rules, the refund limit, the required reason and the action signature are
 * unchanged.
 */
export function ReversalForm({
  saleId,
  lines,
  refundableRemaining,
  paymentMethodId,
  refundMethodOptions,
  canCancel,
  showRequestButton,
}: Props) {
  const [state, formAction, pending] = useActionState(submitReversal, { status: "idle" } as never);
  const [clientReference] = useState(newKey);
  const [kind, setKind] = useState<Kind>("return");
  const [rows, setRows] = useState<Record<string, LineState>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.lineId,
        {
          checked: false,
          quantity: Math.max(1, line.remainingQuantity),
          disposition: "quarantine" as const,
        },
      ]),
    ),
  );

  const update = (lineId: string, patch: Partial<LineState>) =>
    setRows((prev) => ({ ...prev, [lineId]: { ...prev[lineId], ...patch } }));

  const selectedLines = lines.filter((line) => rows[line.lineId]?.checked);
  const linesPayload = selectedLines.map((line) => ({
    lineId: line.lineId,
    quantity: rows[line.lineId].quantity,
    disposition: rows[line.lineId].disposition,
  }));

  const totalQuantity = selectedLines.reduce((sum, line) => sum + rows[line.lineId].quantity, 0);
  const dispositions = [...new Set(selectedLines.map((line) => rows[line.lineId].disposition))];
  const stockTarget =
    dispositions.length === 0
      ? null
      : dispositions.map((disposition) => DISPOSITION_LABEL[disposition]).join(", ");
  const cancellationBlocked = kind === "cancellation" && !canCancel;

  /*
   * TC-SAL-08 step 3: a rejected attempt must keep the entered values. React
   * resets an uncontrolled form after a server action, so the form is remounted
   * once per rejected attempt and the refund, reference and reason start from
   * the values the action handed back. The selected lines and the action type
   * live in this component's state, so they survive the remount.
   */
  const submitted = state.status !== "idle" && state.status !== "ok" ? state.values : undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <input type="hidden" name="clientReference" value={clientReference} />
      <input type="hidden" name="saleId" value={saleId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="lines" value={JSON.stringify(linesPayload)} />

      <div className="flex gap-2" role="radiogroup" aria-label="Action type">
        {(["return", "cancellation", "correction"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={kind === option}
            onClick={() => setKind(option)}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border px-3 py-2 text-sm font-semibold transition-colors duration-[120ms] ${
              kind === option ? "border-brand bg-brand text-white" : "border-line bg-surface text-ink"
            }`}
          >
            {KIND_LABEL[option]}
          </button>
        ))}
      </div>

      {/* Summary: what will be recorded, before it is recorded. */}
      <section aria-label="Summary" className="rounded-xl border border-line bg-surface p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-base font-semibold leading-6 text-ink">{KIND_LABEL[kind]}</p>
            <p className="mt-0.5 text-sm leading-relaxed text-body">{KIND_HELPER[kind]}</p>
          </div>
          <p className="shrink-0 text-right">
            <span className="block text-xs leading-4 text-muted">Refund up to</span>
            <span className="mt-0.5 block text-base font-semibold leading-5 text-ink tabular-nums">
              {formatPeso(refundableRemaining)}
            </span>
          </p>
        </div>

        <p className="mt-2 border-t border-line pt-2 text-sm leading-5 text-body">
          {kind !== "return"
            ? "Items are not changed by this action."
            : selectedLines.length === 0
              ? "No items selected yet."
              : `${selectedLines.length} line${selectedLines.length === 1 ? "" : "s"} · ${totalQuantity} ${plural(totalQuantity, "unit")} → ${stockTarget}`}
        </p>
      </section>

      {kind === "return" && (
        <Section title="Items to return">
          <ul className="space-y-3">
            {lines.map((line) => {
              const row = rows[line.lineId];
              return (
                <li key={line.lineId} className="rounded-xl border border-line p-3">
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1 size-5 shrink-0"
                      checked={row.checked}
                      onChange={() => update(line.lineId, { checked: !row.checked })}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-5 text-ink">
                        {line.productName}
                        {line.variant ? ` — ${line.variant}` : ""}
                      </span>
                      <span className="mt-0.5 block text-xs leading-4 text-muted">
                        Sold {line.quantity} {plural(line.quantity, "unit")} · sellable remaining{" "}
                        {line.remainingQuantity}
                      </span>
                    </span>
                  </label>

                  {/*
                    A line that is not selected is disabled, so it cannot block
                    the form's native validation (for example when the line has
                    no remaining quantity).
                  */}
                  <div className="mt-2 flex flex-wrap items-end gap-3">
                    <label className={FIELD_LABEL}>
                      Quantity
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, line.remainingQuantity)}
                        value={row.quantity}
                        disabled={!row.checked}
                        onChange={(event) =>
                          update(line.lineId, { quantity: Number(event.target.value) })
                        }
                        className="mt-1 h-12 w-24 rounded-xl border border-line bg-surface px-3 text-base text-ink disabled:opacity-50"
                      />
                    </label>
                    <div className="min-w-44">
                      <Select
                        label="Disposition"
                        value={row.disposition}
                        disabled={!row.checked}
                        onChange={(event) =>
                          update(line.lineId, {
                            disposition: event.target.value as LineState["disposition"],
                          })
                        }
                        className="h-12 disabled:opacity-50"
                      >
                        <option value="quarantine">Quarantine (default)</option>
                        <option value="restock">Restock</option>
                        <option value="damaged">Damaged</option>
                      </Select>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {(kind === "return" || kind === "cancellation") && (
        <Section title="Refund (optional)">
          <label className={FIELD_LABEL}>
            Amount
            <input
              name="refundAmount"
              type="number"
              min={0}
              step="0.01"
              defaultValue={submitted?.refundAmount ?? ""}
              className={FIELD_INPUT}
            />
            <span className={FIELD_HELPER}>
              Maximum {formatPeso(refundableRemaining)}.
            </span>
          </label>
          <Select label="Method" name="refundMethodId" defaultValue={paymentMethodId}>
            {refundMethodOptions.map((method) => (
              <option key={method.id} value={method.id}>
                {method.name}
              </option>
            ))}
          </Select>
          <label className={FIELD_LABEL}>
            Reference (optional)
            <input
              name="refundReference"
              type="text"
              maxLength={120}
              defaultValue={submitted?.refundReference ?? ""}
              className={FIELD_INPUT}
            />
          </label>
        </Section>
      )}

      {cancellationBlocked && (
        <p className="text-sm font-medium text-danger">
          This sale already has a return or refund and cannot be cancelled.
        </p>
      )}

      {kind === "correction" && (
        <Section title="Correction">
          <p className="text-sm leading-relaxed text-body">
            Corrections change metadata or quantities only. They never rewrite money.
          </p>
          <Select label="Target line" name="correctionTarget">
            {lines.map((line) => (
              <option key={line.lineId} value={line.lineId}>
                {line.productName} (sold {line.quantity})
              </option>
            ))}
          </Select>
          <label className={FIELD_LABEL}>
            Corrected quantity
            <input name="correctionValue" type="number" min={1} className={FIELD_INPUT} />
          </label>
        </Section>
      )}

      <label className={FIELD_LABEL}>
        Reason (required)
        <input
          name="reason"
          type="text"
          required
          maxLength={500}
          defaultValue={submitted?.reason ?? ""}
          className={FIELD_INPUT}
        />
        <span className={FIELD_HELPER}>Stored with the record for review.</span>
      </label>

      {"message" in state && state.message ? (
        <AlertBanner
          key={String(state.message)}
          tone="error"
          message={String(state.message)}
          focusOnAppear
        />
      ) : null}
      {state.status === "ok" &&
      state.result.result.authorizationId &&
      !state.result.result.returnRefundId &&
      !state.result.result.cancellationId &&
      !state.result.result.correctionId ? (
        <AlertBanner
          tone="info"
          message={`Approval requested (request ${state.result.result.authorizationId}). An Owner or Manager must approve it before it takes effect.`}
        />
      ) : null}
      {state.status === "ok" &&
      (state.result.result.returnRefundId ||
        state.result.result.cancellationId ||
        state.result.result.correctionId) ? (
        <AlertBanner
          tone="success"
          message={`Recorded${state.result.result.idempotentReplay ? " (already recorded)" : ""}.`}
        />
      ) : null}

      <div className="space-y-2">
        <button
          type="submit"
          name="intent"
          value="record"
          disabled={pending || cancellationBlocked}
          className={buttonClasses("primary", "w-full")}
        >
          {pending ? "Recording…" : "Record action"}
        </button>
        {showRequestButton ? (
          <button
            type="submit"
            name="intent"
            value="request"
            disabled={pending || cancellationBlocked}
            className={buttonClasses("secondary", "w-full")}
          >
            Request approval
          </button>
        ) : null}
      </div>
    </form>
  );
}

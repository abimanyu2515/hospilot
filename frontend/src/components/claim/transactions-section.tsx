"use client";

import { useState, type FormEvent } from "react";

import { ApiError, type TransactionOut, type TransactionStatus, type TransactionType } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/claims";
import { useClaimTransactions } from "@/lib/use-claim-transactions";
import { DetailSection } from "./section";

const TRANSACTION_TYPE_LABEL: Record<TransactionType | "all", string> = {
  all: "All types",
  billed: "Billed charge",
  insurer_payment: "Insurer payment",
  patient_responsibility: "Patient responsibility",
  adjustment: "Adjustment",
};

const TRANSACTION_STATUS_LABEL: Record<TransactionStatus | "all", string> = {
  all: "All statuses",
  recorded: "Recorded",
  estimated: "Estimated",
  pending: "Pending",
};

const STATUS_STYLE: Record<TransactionStatus, string> = {
  recorded: "bg-status-approved/8 ring-status-approved/25 text-status-approved",
  estimated: "bg-status-info/8 ring-status-info/30 text-status-info",
  pending: "bg-muted/8 ring-muted/25 text-muted",
};

const TYPE_OPTIONS: readonly ("all" | TransactionType)[] = [
  "all",
  "billed",
  "insurer_payment",
  "patient_responsibility",
  "adjustment",
];
const STATUS_OPTIONS: readonly ("all" | TransactionStatus)[] = [
  "all",
  "recorded",
  "estimated",
  "pending",
];
const PAGE_SIZE = 50;

export function TransactionsSection({
  claimNumber,
  currency,
}: {
  claimNumber: string;
  currency: string;
}) {
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | TransactionStatus>("all");
  const [offset, setOffset] = useState(0);
  const transactions = useClaimTransactions(claimNumber, {
    transactionType: typeFilter === "all" ? undefined : typeFilter,
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: PAGE_SIZE,
    offset,
  });
  const { state } = transactions;
  const data: TransactionOut[] = state.kind === "ready" ? state.transactions : [];
  const isFiltering = typeFilter !== "all" || statusFilter !== "all";
  const [showForm, setShowForm] = useState(false);
  const [posting, setPosting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [transactionType, setTransactionType] = useState<TransactionType>("billed");
  const [transactionStatus, setTransactionStatus] = useState<TransactionStatus>("recorded");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [occurredAt, setOccurredAt] = useState("");

  function openForm() {
    const now = new Date();
    const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
    setOccurredAt(localNow.toISOString().slice(0, 16));
    setSubmitError(null);
    setShowForm(true);
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPosting(true);
    setSubmitError(null);
    setConfirmation(null);
    try {
      await transactions.post({
        transaction_type: transactionType,
        amount,
        currency,
        status: transactionStatus,
        reference: reference.trim(),
        occurred_at: new Date(occurredAt).toISOString(),
      });
      setTypeFilter("all");
      setStatusFilter("all");
      setOffset(0);
      setAmount("");
      setReference("");
      setShowForm(false);
      setConfirmation("Synthetic transaction added to the ledger.");
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "The transaction couldn't be saved. Check the details and try again.",
      );
    } finally {
      setPosting(false);
    }
  }

  const filterRow = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-ink/8 px-5 py-3 text-sm">
      <span className="font-semibold text-muted">Filter by type</span>
      {TYPE_OPTIONS.map((type) => (
        <button
          key={type}
          type="button"
          onClick={() => {
            setTypeFilter(type);
            setOffset(0);
          }}
          aria-pressed={typeFilter === type}
          className={`rounded-md border px-2 py-1 text-xs font-semibold ${
            typeFilter === type
              ? "border-ink bg-ink text-paper"
              : "border-ink/15 bg-paper hover:border-ink/40"
          }`}
        >
          {TRANSACTION_TYPE_LABEL[type]}
        </button>
      ))}
      <span className="font-semibold text-muted">Filter by status</span>
      {STATUS_OPTIONS.map((status) => (
        <button
          key={status}
          type="button"
          onClick={() => {
            setStatusFilter(status);
            setOffset(0);
          }}
          aria-pressed={statusFilter === status}
          className={`rounded-md border px-2 py-1 text-xs font-semibold ${
            statusFilter === status
              ? "border-ink bg-ink text-paper"
              : "border-ink/15 bg-paper hover:border-ink/40"
          }`}
        >
          {TRANSACTION_STATUS_LABEL[status]}
        </button>
      ))}
    </div>
  );

  return (
    <DetailSection
      id="transactions"
      title="Transactions"
      aside={
        state.kind === "ready"
          ? `${data.length} of ${state.total} matching transaction${state.total === 1 ? "" : "s"}`
          : undefined
      }
      intro={
        <>
          A read-only money ledger for this claim: billed charges, insurer payments, patient
          responsibility, and adjustments. Adding an entry records synthetic demo data only; it
          never initiates a payment or touches a financial account.
        </>
      }
    >
      {state.kind === "loading" && (
        <p role="status" className="px-5 py-4 text-sm text-muted">
          Loading transaction ledger…
        </p>
      )}
      {state.kind === "error" && (
        <div role="alert" className="bg-status-denied/6 px-5 py-4 text-sm">
          <span className="font-semibold">The transaction ledger didn&apos;t load.</span>{" "}
          {state.message}{" "}
          <button
            type="button"
            onClick={transactions.retry}
            className="font-semibold text-action hover:underline"
          >
            Try again
          </button>
        </div>
      )}
      {state.kind === "ready" && (
        <>
          <div className="border border-ink/10 rounded-md p-4">
            <h3 className="font-semibold mb-1">Claim totals</h3>
            <p className="mb-3 text-xs text-muted">
              Only recorded amounts contribute to recorded totals. Estimates and pending amounts
              remain separate.
            </p>
            <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-4 text-sm">
              <SummaryAmount label="Billed" amounts={state.summary.billed} currency={currency} />
              <SummaryAmount label="Approved" amounts={state.summary.approved} currency={currency} />
              <SummaryAmount label="Paid" amounts={state.summary.paid} currency={currency} />
              <SummaryAmount
                label="Outstanding"
                amounts={state.summary.outstanding}
                currency={currency}
                unavailableHint="Requires recorded approval and insurer payment amounts."
              />
            </dl>
            {data.length === 0 && (
              <p className="mt-3 text-sm text-muted">
                No transaction records yet. Totals are unavailable, not zero.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <p className="text-sm text-muted">
              Patient responsibility is an amount owed, not a payment.
            </p>
            {!showForm && (
              <button
                type="button"
                onClick={openForm}
                className="rounded-md bg-ink px-3 py-2 text-sm font-semibold text-paper hover:bg-ink/85"
              >
                Add transaction
              </button>
            )}
          </div>

          {showForm && (
            <form onSubmit={submitTransaction} className="grid gap-4 border-y border-ink/10 p-5">
              <p className="text-sm text-muted">
                This adds a synthetic ledger entry only. It does not send money.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">
                  Type
                  <select
                    value={transactionType}
                    onChange={(event) => setTransactionType(event.target.value as TransactionType)}
                    className="rounded-md border border-ink/20 bg-paper px-3 py-2 font-normal"
                  >
                    {TYPE_OPTIONS.filter((type) => type !== "all").map((type) => (
                      <option key={type} value={type}>
                        {TRANSACTION_TYPE_LABEL[type]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Amount ({currency})
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    className="rounded-md border border-ink/20 bg-paper px-3 py-2 font-normal"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Status
                  <select
                    value={transactionStatus}
                    onChange={(event) =>
                      setTransactionStatus(event.target.value as TransactionStatus)
                    }
                    className="rounded-md border border-ink/20 bg-paper px-3 py-2 font-normal"
                  >
                    {(["recorded", "estimated", "pending"] as const).map((status) => (
                      <option key={status} value={status}>
                        {TRANSACTION_STATUS_LABEL[status]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Date and time
                  <input
                    required
                    type="datetime-local"
                    value={occurredAt}
                    onChange={(event) => setOccurredAt(event.target.value)}
                    className="rounded-md border border-ink/20 bg-paper px-3 py-2 font-normal"
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
                  Source or reference
                  <input
                    required
                    maxLength={255}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    className="rounded-md border border-ink/20 bg-paper px-3 py-2 font-normal"
                  />
                </label>
              </div>
              {submitError && (
                <p role="alert" className="text-sm text-status-denied">
                  {submitError}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={posting}
                  className="rounded-md bg-ink px-3 py-2 text-sm font-semibold text-paper disabled:opacity-60"
                >
                  {posting ? "Saving…" : "Save transaction"}
                </button>
                <button
                  type="button"
                  disabled={posting}
                  onClick={() => setShowForm(false)}
                  className="rounded-md border border-ink/20 px-3 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {confirmation && (
            <p role="status" className="px-5 py-2 text-sm text-status-approved">
              {confirmation}
            </p>
          )}

          {(state.total > 0 || isFiltering) && filterRow}
          {data.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm divide-y divide-ink/8">
                <thead>
                  <tr className="border-b border-ink/10 text-muted">
                    <th scope="col" className="px-5 py-3 font-semibold">Date</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Type</th>
                    <th scope="col" className="px-3 py-3 font-semibold text-right">Amount</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="px-5 py-3 text-muted">
                        {formatDateTime(transaction.occurred_at)}
                      </td>
                      <td className="px-3 py-3 font-semibold">
                        {TRANSACTION_TYPE_LABEL[transaction.transaction_type]}
                      </td>
                      <td className="px-3 py-3 font-semibold text-right">
                        {formatMoney(transaction.amount, transaction.currency)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[transaction.status]}`}
                        >
                          {TRANSACTION_STATUS_LABEL[transaction.status]}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-muted">
                        {transaction.reference}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : isFiltering ? (
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm text-muted">
              <p>No transactions match these filters.</p>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter("all");
                  setStatusFilter("all");
                  setOffset(0);
                }}
                className="font-semibold text-action hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : null}
          {state.total > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-ink/8 px-5 py-3 text-sm">
              <span className="text-muted">
                Showing {offset + 1}–{Math.min(offset + data.length, state.total)} of {state.total}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  className="rounded border border-ink/20 px-3 py-1.5 font-semibold disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={offset + PAGE_SIZE >= state.total}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                  className="rounded border border-ink/20 px-3 py-1.5 font-semibold disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </DetailSection>
  );
}

function SummaryAmount({
  label,
  amounts,
  currency,
  unavailableHint,
}: {
  label: string;
  amounts: { recorded: string | null; estimated: string | null; pending: string | null };
  currency: string;
  unavailableHint?: string;
}) {
  return (
    <div>
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold text-right">
        {amounts.recorded === null ? "Not recorded" : formatMoney(amounts.recorded, currency)}
      </dd>
      {amounts.estimated !== null && (
        <dd className="text-right text-xs text-status-info">
          Estimated: {formatMoney(amounts.estimated, currency)}
        </dd>
      )}
      {amounts.pending !== null && (
        <dd className="text-right text-xs text-muted">
          Pending: {formatMoney(amounts.pending, currency)}
        </dd>
      )}
      {amounts.recorded === null && unavailableHint && (
        <dd className="text-right text-xs text-muted">{unavailableHint}</dd>
      )}
    </div>
  );
}

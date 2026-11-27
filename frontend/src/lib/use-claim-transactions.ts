"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  createTransaction,
  listClaimTransactions,
  type TransactionCreate,
  type TransactionListResponse,
  type TransactionStatus,
  type TransactionSummary,
  type TransactionType,
} from "@/lib/api";

export type ClaimTransactionsState =
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | {
      kind: "ready";
      transactions: TransactionListResponse["transactions"];
      total: number;
      summary: TransactionSummary;
    };

/** A claim's money ledger: billed charges, insurer payments, patient
 *  responsibility, and adjustments. Posting records data, never a payment. */
export function useClaimTransactions(
  claimNumber: string,
  {
    transactionType,
    status,
    limit = 50,
    offset = 0,
  }: {
    transactionType?: TransactionType;
    status?: TransactionStatus;
    limit?: number;
    offset?: number;
  } = {},
) {
  const { isLoaded, getToken } = useAuth();
  const [state, setState] = useState<ClaimTransactionsState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${claimNumber}:${transactionType ?? ""}:${status ?? ""}:${limit}:${offset}`;
  const [loadedFor, setLoadedFor] = useState(requestKey);
  if (loadedFor !== requestKey) {
    setLoadedFor(requestKey);
    setState({ kind: "loading" });
  }

  const token = useCallback(async () => {
    const value = await getToken();
    if (!value) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
    return value;
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    const controller = new AbortController();
    token()
      .then((value) =>
        listClaimTransactions(value, claimNumber, {
          transactionType,
          status,
          limit,
          offset,
          signal: controller.signal,
        }),
      )
      .then((response) =>
        setState({
          kind: "ready",
          transactions: response.transactions,
          total: response.total,
          summary: response.summary,
        }),
      )
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState(
          error instanceof ApiError
            ? { kind: "error", message: error.message, status: error.status }
            : { kind: "error", message: "Something went wrong while loading the transaction ledger." },
        );
      });
    return () => controller.abort();
  }, [attempt, claimNumber, isLoaded, limit, offset, status, token, transactionType]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  /** Posts a synthetic ledger entry. Throws ApiError; no payment is initiated. */
  const post = useCallback(
    async (body: Omit<TransactionCreate, "claim_number" | "currency"> & { currency?: string }) => {
      const created = await createTransaction(await token(), {
        ...body,
        claim_number: claimNumber,
        currency: body.currency ?? "USD",
      });
      setState({ kind: "loading" });
      setAttempt((n) => n + 1);
      return created;
    },
    [claimNumber, token],
  );

  return { state, refresh, retry, post };
}

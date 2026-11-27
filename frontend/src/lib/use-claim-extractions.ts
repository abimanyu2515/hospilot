"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  listClaimExtractions,
  rerunExtraction,
  reviewExtractedField,
  type DocumentExtraction,
  type ExtractionStatus,
  type ReviewAction,
} from "@/lib/api";

export type ClaimExtractionsState =
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | { kind: "ready"; extractions: DocumentExtraction[] };

const POLL_MS = 3000;
const ACTIVE: ExtractionStatus[] = ["queued", "running"];

export function isActive(status: ExtractionStatus) {
  return ACTIVE.includes(status);
}

/** Extraction results for a claim's uploaded documents. Polls while any document is being read. */
export function useClaimExtractions(claimNumber: string) {
  const { isLoaded, getToken } = useAuth();
  const [state, setState] = useState<ClaimExtractionsState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [loadedFor, setLoadedFor] = useState(claimNumber);
  if (loadedFor !== claimNumber) {
    setLoadedFor(claimNumber);
    setState({ kind: "loading" });
  }

  const token = useCallback(async () => {
    const t = await getToken();
    if (!t) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
    return t;
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    const controller = new AbortController();
    token()
      .then((t) => listClaimExtractions(t, claimNumber, controller.signal))
      .then((data) => setState({ kind: "ready", extractions: data.extractions }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // Keep showing results already on screen if a background poll fails.
        setState((s) =>
          s.kind === "ready" && attempt > 0
            ? s
            : error instanceof ApiError
              ? { kind: "error", message: error.message, status: error.status }
              : { kind: "error", message: "Something went wrong while loading extracted information." },
        );
      });
    return () => controller.abort();
  }, [attempt, claimNumber, isLoaded, token]);

  const anyActive = state.kind === "ready" && state.extractions.some((e) => isActive(e.status));
  useEffect(() => {
    if (!anyActive) return;
    const timer = setTimeout(() => setAttempt((n) => n + 1), POLL_MS);
    return () => clearTimeout(timer);
  }, [anyActive, state]);

  const refresh = useCallback(() => setAttempt((n) => n + 1), []);
  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  /** Starts a new read. Throws ApiError (409 when reviewed fields would be replaced and force is off). */
  const rerun = useCallback(
    async (documentId: string, force = false) => {
      const updated = await rerunExtraction(await token(), claimNumber, documentId, { force });
      setState((s) =>
        s.kind === "ready"
          ? {
              kind: "ready",
              extractions: s.extractions.map((e) =>
                e.document_id === documentId ? { ...updated, original_filename: e.original_filename } : e,
              ),
            }
          : s,
      );
    },
    [claimNumber, token],
  );

  /** Saves a review and updates that one field in place. Throws ApiError. */
  const review = useCallback(
    async (fieldId: string, body: { action: ReviewAction; value?: string; note?: string }) => {
      const updated = await reviewExtractedField(await token(), claimNumber, fieldId, body);
      setState((s) =>
        s.kind === "ready"
          ? {
              kind: "ready",
              extractions: s.extractions.map((e) => ({
                ...e,
                fields: e.fields.map((f) => (f.id === fieldId ? updated : f)),
              })),
            }
          : s,
      );
    },
    [claimNumber, token],
  );

  return { state, refresh, retry, rerun, review };
}

"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";

import {
  ApiError,
  clearCoverageCheckReview,
  listCoverageChecks,
  reviewCoverageCheck,
  type CoverageCheck,
  type CoverageChecksResponse,
} from "@/lib/api";

export type CoverageChecksState =
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | { kind: "ready"; data: CoverageChecksResponse };

function withCheck(data: CoverageChecksResponse, updated: CoverageCheck): CoverageChecksResponse {
  const checks = data.checks.map((c) => (c.rule_id === updated.rule_id ? updated : c));
  return { ...data, checks, needs_review: checks.filter((c) => c.routing === "needs_review").length };
}

/**
 * Coverage checks for a claim. `revision` should change whenever the claim's evidence
 * may have changed (an extraction finished, a field was corrected); the checks are
 * worked out again on the server each time.
 */
export function useCoverageChecks(claimNumber: string, revision: string) {
  const { isLoaded, getToken } = useAuth();
  const [state, setState] = useState<CoverageChecksState>({ kind: "loading" });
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
      .then((t) => listCoverageChecks(t, claimNumber, controller.signal))
      .then((data) => setState({ kind: "ready", data }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // Keep results already on screen if a background refresh fails.
        setState((s) =>
          s.kind === "ready"
            ? s
            : error instanceof ApiError
              ? { kind: "error", message: error.message, status: error.status }
              : { kind: "error", message: "Something went wrong while loading coverage checks." },
        );
      });
    return () => controller.abort();
  }, [attempt, claimNumber, isLoaded, revision, token]);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  /** Saves a review note. Throws ApiError with a readable message. */
  const review = useCallback(
    async (ruleId: string, note: string) => {
      const updated = await reviewCoverageCheck(await token(), claimNumber, ruleId, note);
      setState((s) => (s.kind === "ready" ? { kind: "ready", data: withCheck(s.data, updated) } : s));
    },
    [claimNumber, token],
  );

  /** Removes the review, then reloads so routing is worked out again. Throws ApiError. */
  const clearReview = useCallback(
    async (ruleId: string) => {
      await clearCoverageCheckReview(await token(), claimNumber, ruleId);
      setAttempt((n) => n + 1);
    },
    [claimNumber, token],
  );

  return { state, retry, review, clearReview };
}

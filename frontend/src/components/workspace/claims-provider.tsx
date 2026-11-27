"use client";

import { useAuth } from "@clerk/nextjs";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  ApiError,
  createReviewerDecision,
  fetchDemoClaims,
  listReviewerDecisions,
  type ClaimStatus,
  type ClaimSummary,
  type DecisionOut,
} from "@/lib/api";
import { STATUS } from "@/lib/claims";
import { DEMO_RECORDS } from "@/lib/demo/records";
import type { DecisionAction, ReviewerDecision, WorkspaceClaim } from "@/lib/demo/types";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | { kind: "ready"; claims: ClaimSummary[] };

export type ClaimsState =
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | { kind: "ready"; claims: WorkspaceClaim[] };

interface ClaimsContextValue {
  state: ClaimsState;
  retry: () => void;
  recordDecision: (input: {
    claimNumber: string;
    action: DecisionAction;
    rationale: string;
    reviewer: string;
  }) => Promise<ReviewerDecision>;
}

export const ClaimsContext = createContext<ClaimsContextValue | null>(null);

export const DECISION_RESULT: Record<DecisionAction, ClaimStatus> = {
  approve: "approved",
  request_info: "needs_info",
  reject: "denied",
};

function byNewest(a: { at: string }, b: { at: string }) {
  return b.at.localeCompare(a.at);
}

function toReviewerDecision(d: DecisionOut): ReviewerDecision {
  return {
    id: d.id,
    claimNumber: d.claim_number,
    action: d.action,
    rationale: d.rationale,
    reviewer: d.reviewer,
    at: d.at,
    origin: d.origin,
  };
}

function enrich(claim: ClaimSummary, decisions: ReviewerDecision[]): WorkspaceClaim {
  const detail = DEMO_RECORDS[claim.claim_number] ?? null;
  const mine = decisions.filter((d) => d.claimNumber === claim.claim_number);
  const decisionsList = [...(detail?.decisions ?? []), ...mine].sort(byNewest);
  const latestReviewerDecision = [...mine].sort(byNewest)[0];
  const effectiveStatus = latestReviewerDecision
    ? DECISION_RESULT[latestReviewerDecision.action]
    : claim.status;
  return {
    ...claim,
    effectiveStatus,
    detail,
    decisions: decisionsList,
    updatedAt: latestReviewerDecision?.at ?? detail?.updatedAt ?? null,
    // A server decision supersedes the record's pending action.
    pendingAction: latestReviewerDecision
      ? STATUS[effectiveStatus].nextAction
      : (detail?.pendingAction ?? STATUS[claim.status].nextAction),
  };
}

/** Loads claims once for the whole workspace, joins them with demo records, and
 *  loads reviewer decisions from the server. Decisions are attributable to the
 *  signed-in reviewer and reviewable in each claim's audit trail. */
export function ClaimsProvider({ children }: { children: ReactNode }) {
  const { isLoaded, getToken } = useAuth();
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  // Decisions persisted on the server; the source of truth for effective status.
  const [serverDecisions, setServerDecisions] = useState<ReviewerDecision[]>([]);

  useEffect(() => {
    if (!isLoaded) return;
    const controller = new AbortController();
    let token: string | null = null;
    getToken()
      .then((t) => {
        token = t;
        // proxy.ts only lets signed-in users reach the workspace, so a missing
        // token means the session ended (for example, in another tab).
        if (!token) throw new ApiError("Your session has ended. Sign in again to load claims.", 401);
        return fetchDemoClaims(token, controller.signal);
      })
      .then((claimsResponse) => {
        setLoad({ kind: "ready", claims: claimsResponse.claims });
        if (!token) return;
        // Decisions are best-effort: claims still load from their seeded status
        // if the decision API isn't ready yet.
        return listReviewerDecisions(token, undefined, controller.signal)
          .then((decisions) => setServerDecisions(decisions.map(toReviewerDecision)))
          .catch((error) => {
            console.warn("Couldn't load reviewer decisions:", error);
          });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(
          error instanceof ApiError
            ? { kind: "error", message: error.message, status: error.status }
            : { kind: "error", message: "Something went wrong while loading claims." },
        );
      });
    return () => controller.abort();
  }, [attempt, isLoaded, getToken]);

  const retry = useCallback(() => {
    setLoad({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const recordDecision = useCallback<ClaimsContextValue["recordDecision"]>(async (input) => {
    const t = await getToken();
    if (!t) throw new ApiError("Your session has ended. Sign in again to record a decision.", 401);
    const created = await createReviewerDecision(t, input.claimNumber, {
      action: input.action,
      rationale: input.rationale,
    });
    // Refresh decisions so the new decision is reflected everywhere (status, audit trail).
    const refreshed = await listReviewerDecisions(t, undefined);
    setServerDecisions(refreshed.map(toReviewerDecision));
    return toReviewerDecision(created);
  }, [getToken]);

  const state = useMemo<ClaimsState>(() => {
    if (load.kind !== "ready") return load;
    return { kind: "ready", claims: load.claims.map((c) => enrich(c, serverDecisions)) };
  }, [load, serverDecisions]);

  const value = useMemo(() => ({ state, retry, recordDecision }), [state, retry, recordDecision]);
  return <ClaimsContext.Provider value={value}>{children}</ClaimsContext.Provider>;
}

export function useClaims(): ClaimsContextValue {
  const ctx = useContext(ClaimsContext);
  if (!ctx) throw new Error("useClaims must be used inside <ClaimsProvider>");
  return ctx;
}

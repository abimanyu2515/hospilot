"use client";

import { useAuth } from "@clerk/nextjs";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { ApiError, fetchDemoClaims, type ClaimStatus, type ClaimSummary } from "@/lib/api";
import { STATUS } from "@/lib/claims";
import { decisionStore } from "@/lib/demo/decision-store";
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
  }) => ReviewerDecision;
}

const ClaimsContext = createContext<ClaimsContextValue | null>(null);

export const DECISION_RESULT: Record<DecisionAction, ClaimStatus> = {
  approve: "approved",
  request_info: "needs_info",
  reject: "denied",
};

function byNewest(a: { at: string }, b: { at: string }) {
  return b.at.localeCompare(a.at);
}

function enrich(claim: ClaimSummary, local: ReviewerDecision[]): WorkspaceClaim {
  const detail = DEMO_RECORDS[claim.claim_number] ?? null;
  const mine = local.filter((d) => d.claimNumber === claim.claim_number);
  const decisions = [...(detail?.decisions ?? []), ...mine].sort(byNewest);
  const latestLocal = [...mine].sort(byNewest)[0];
  const effectiveStatus = latestLocal ? DECISION_RESULT[latestLocal.action] : claim.status;
  return {
    ...claim,
    effectiveStatus,
    detail,
    decisions,
    updatedAt: latestLocal?.at ?? detail?.updatedAt ?? null,
    // A local decision supersedes the record's pending action.
    pendingAction: latestLocal
      ? STATUS[effectiveStatus].nextAction
      : (detail?.pendingAction ?? STATUS[claim.status].nextAction),
  };
}

/** Loads claims once for the whole workspace and joins them with demo records. */
export function ClaimsProvider({ children }: { children: ReactNode }) {
  const { isLoaded, getToken } = useAuth();
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const localDecisions = useSyncExternalStore(
    decisionStore.subscribe,
    decisionStore.getSnapshot,
    decisionStore.getServerSnapshot,
  );

  useEffect(() => {
    if (!isLoaded) return;
    const controller = new AbortController();
    getToken()
      .then((token) => {
        // proxy.ts only lets signed-in users reach the workspace, so a missing
        // token means the session ended (for example, in another tab).
        if (!token) throw new ApiError("Your session has ended. Sign in again to load claims.", 401);
        return fetchDemoClaims(token, controller.signal);
      })
      .then((data) => setLoad({ kind: "ready", claims: data.claims }))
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

  const recordDecision = useCallback<ClaimsContextValue["recordDecision"]>((input) => {
    const decision: ReviewerDecision = {
      ...input,
      id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString(),
      origin: "local",
    };
    decisionStore.add(decision);
    return decision;
  }, []);

  const state = useMemo<ClaimsState>(() => {
    if (load.kind !== "ready") return load;
    return { kind: "ready", claims: load.claims.map((c) => enrich(c, localDecisions)) };
  }, [load, localDecisions]);

  const value = useMemo(() => ({ state, retry, recordDecision }), [state, retry, recordDecision]);
  return <ClaimsContext.Provider value={value}>{children}</ClaimsContext.Provider>;
}

export function useClaims(): ClaimsContextValue {
  const ctx = useContext(ClaimsContext);
  if (!ctx) throw new Error("useClaims must be used inside <ClaimsProvider>");
  return ctx;
}

"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useState } from "react";

import { ApiError, deleteClaimDocument, listClaimDocuments, type UploadedDocument } from "@/lib/api";

export type ClaimDocumentsState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string; status?: number }
  | { kind: "ready"; documents: UploadedDocument[] };

/** Documents uploaded to a claim through the API. Pass null to load nothing. */
export function useClaimDocuments(claimNumber: string | null) {
  const { isLoaded, getToken } = useAuth();
  const [state, setState] = useState<ClaimDocumentsState>({ kind: claimNumber ? "loading" : "idle" });
  const [attempt, setAttempt] = useState(0);
  // Reset to loading when the claim changes (adjusting state during render).
  const [loadedFor, setLoadedFor] = useState(claimNumber);
  if (loadedFor !== claimNumber) {
    setLoadedFor(claimNumber);
    setState({ kind: claimNumber ? "loading" : "idle" });
  }

  useEffect(() => {
    if (!isLoaded || !claimNumber) return;
    const controller = new AbortController();
    getToken()
      .then((token) => {
        if (!token) throw new ApiError("Your session has ended. Sign in again to see uploads.", 401);
        return listClaimDocuments(token, claimNumber, controller.signal);
      })
      .then((data) => setState({ kind: "ready", documents: data.documents }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState(
          error instanceof ApiError
            ? { kind: "error", message: error.message, status: error.status }
            : { kind: "error", message: "Something went wrong while loading uploaded documents." },
        );
      });
    return () => controller.abort();
  }, [attempt, claimNumber, isLoaded, getToken]);

  /** Re-fetch quietly, keeping the current list on screen until the new one arrives. */
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  const retry = useCallback(() => {
    setState({ kind: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  /** Deletes on the server, then drops the document from the list. Throws ApiError. */
  const remove = useCallback(
    async (documentId: string) => {
      if (!claimNumber) return;
      const token = await getToken();
      if (!token) throw new ApiError("Your session has ended. Sign in again to remove documents.", 401);
      await deleteClaimDocument(token, claimNumber, documentId);
      setState((s) =>
        s.kind === "ready" ? { kind: "ready", documents: s.documents.filter((d) => d.id !== documentId) } : s,
      );
    },
    [claimNumber, getToken],
  );

  return { state, refresh, retry, remove };
}

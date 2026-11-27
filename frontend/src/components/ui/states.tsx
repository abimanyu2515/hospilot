"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { API_BASE_URL } from "@/lib/api";
import type { WorkspaceClaim } from "@/lib/demo/types";
import { useClaims } from "@/components/workspace/claims-provider";

import { Panel } from "./page-header";

export function LoadingBlock({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg bg-paper ring-1 ring-ink/5" />
      ))}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  status,
  onRetry,
}: {
  title: string;
  message: string;
  status?: number;
  onRetry?: () => void;
}) {
  // No status: the request never got a response, so show connection help.
  const unreachable = status === undefined;
  return (
    <Panel>
      <div role="alert" className="px-6 py-10 sm:px-10">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 max-w-prose">{message}</p>
        {unreachable && (
          <p className="mt-3 max-w-prose text-sm text-muted">
            Start the backend from the <code className="font-semibold">backend</code> folder with{" "}
            <code className="font-semibold">uvicorn app.main:app --reload</code>, then try again. The
            workspace is calling {API_BASE_URL}; change it with{" "}
            <code className="font-semibold">NEXT_PUBLIC_API_BASE_URL</code>. If the backend is
            running, check that this page&apos;s address is in the backend&apos;s{" "}
            <code className="font-semibold">CORS_ORIGINS</code>.
          </p>
        )}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-5 rounded-md bg-action px-4 py-2 text-sm font-semibold text-paper hover:bg-action/90"
          >
            Try again
          </button>
        )}
      </div>
    </Panel>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string } | { onClick: () => void; label: string };
}) {
  return (
    <div className="px-5 py-10">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-prose text-sm text-muted">{children}</div>}
      {action &&
        ("href" in action ? (
          <Link
            href={action.href}
            className="mt-3 inline-block text-sm font-semibold text-action underline-offset-4 hover:underline"
          >
            {action.label}
          </Link>
        ) : (
          <button
            type="button"
            onClick={action.onClick}
            className="mt-3 text-sm font-semibold text-action underline-offset-4 hover:underline"
          >
            {action.label}
          </button>
        ))}
    </div>
  );
}

/**
 * Renders loading and error states for the shared claims load, and calls
 * `children` with the claims once they are ready.
 */
export function WithClaims({
  loadingLabel = "Loading claims",
  children,
}: {
  loadingLabel?: string;
  children: (claims: WorkspaceClaim[]) => ReactNode;
}) {
  const { state, retry } = useClaims();
  if (state.kind === "loading") return <LoadingBlock label={loadingLabel} />;
  if (state.kind === "error")
    return (
      <ErrorState
        title="Claims didn't load"
        message={state.message}
        status={state.status}
        onRetry={retry}
      />
    );
  return <>{children(state.claims)}</>;
}

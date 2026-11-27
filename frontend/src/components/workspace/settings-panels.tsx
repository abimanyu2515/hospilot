"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { API_BASE_URL } from "@/lib/api";
import { Panel, PanelHeader } from "@/components/ui/page-header";

interface Health {
  service: string;
  environment: string;
  llm_configured: boolean;
}

interface Readiness {
  status: "ready" | "not_ready";
  database: boolean;
  pgvector: boolean;
  migrations: boolean;
  detail: string | null;
}

type Probe =
  | { kind: "checking" }
  | { kind: "unreachable" }
  | { kind: "ok"; health: Health; ready: Readiness | null };

async function probe(signal: AbortSignal): Promise<Probe> {
  try {
    // Both endpoints are public; neither needs the Clerk token.
    const health = await fetch(`${API_BASE_URL}/health`, { signal, cache: "no-store" });
    if (!health.ok) return { kind: "unreachable" };
    const ready = await fetch(`${API_BASE_URL}/health/ready`, { signal, cache: "no-store" });
    // /health/ready answers 503 with a body when a dependency isn't ready.
    const readyBody = ready.status === 200 || ready.status === 503 ? ((await ready.json()) as Readiness) : null;
    return { kind: "ok", health: (await health.json()) as Health, ready: readyBody };
  } catch (error) {
    if (signal.aborted) throw error;
    return { kind: "unreachable" };
  }
}

export function SettingsPanels() {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <ConnectionPanel />
      <div className="space-y-6">
        <ServerDataPanel />
        <Panel className="p-5">
          <h2 className="font-semibold">Account</h2>
          <p className="mt-1 text-sm text-muted">Change your name, email, or password on your profile.</p>
          <Link href="/profile" className="mt-3 inline-block text-sm font-semibold text-action hover:underline">
            Open profile
          </Link>
        </Panel>
      </div>
    </div>
  );
}

function ConnectionPanel() {
  const [state, setState] = useState<Probe>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    probe(controller.signal).then(setState, () => {});
    return () => controller.abort();
  }, [attempt]);

  const recheck = useCallback(() => {
    setState({ kind: "checking" });
    setAttempt((n) => n + 1);
  }, []);

  const rows: { label: string; ok: boolean | null; okText: string; badText: string }[] =
    state.kind === "ok"
      ? [
          { label: "API", ok: true, okText: `Reachable (${state.health.environment})`, badText: "" },
          { label: "Database", ok: state.ready?.database ?? null, okText: "Connected", badText: "Not connected" },
          { label: "Vector search (pgvector)", ok: state.ready?.pgvector ?? null, okText: "Installed", badText: "Not installed" },
          { label: "Database migrations", ok: state.ready?.migrations ?? null, okText: "Up to date", badText: "Not applied" },
          {
            label: "AI provider",
            ok: state.health.llm_configured,
            okText: "Configured",
            badText: "Not configured (automated checks shown are demo data)",
          },
        ]
      : [];

  return (
    <section aria-labelledby="conn-heading">
      <Panel>
        <PanelHeader
          id="conn-heading"
          title="Connection"
          aside={
            <button type="button" onClick={recheck} className="font-semibold text-action hover:underline">
              Check again
            </button>
          }
        />
        <div className="px-5 py-4" aria-live="polite">
          <p className="text-sm text-muted">
            API address: <span className="font-semibold text-ink">{API_BASE_URL}</span>
          </p>
          {state.kind === "checking" && <p className="mt-3 text-sm">Checking the API…</p>}
          {state.kind === "unreachable" && (
            <p role="alert" className="mt-3 text-sm">
              <span className="font-semibold">Can&apos;t reach the API.</span> Start the backend, or check
              NEXT_PUBLIC_API_BASE_URL and the backend&apos;s CORS_ORIGINS.
            </p>
          )}
          {state.kind === "ok" && (
            <dl className="mt-3 divide-y divide-ink/8">
              {rows.map((r) => (
                <div key={r.label} className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-sm">{r.label}</dt>
                  <dd
                    className={`text-right text-sm font-semibold ${
                      r.ok === null ? "text-muted" : r.ok ? "text-status-approved" : "text-status-info"
                    }`}
                  >
                    {r.ok === null ? "Unknown" : r.ok ? r.okText : r.badText}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {state.kind === "ok" && state.ready?.detail && (
            <p className="mt-2 text-sm text-muted">Detail: {state.ready.detail}</p>
          )}
        </div>
      </Panel>
    </section>
  );
}

function ServerDataPanel() {
  return (
    <section aria-labelledby="server-heading">
      <Panel className="p-5">
        <h2 id="server-heading" className="font-semibold">
          Reviewer decisions
        </h2>
        <p className="mt-1 text-sm text-muted">
          Reviewer decisions are saved to the server and attributed to the signed-in
          reviewer. They appear in the audit history on each claim and drive the
          claim&apos;s status everywhere in the workspace.
        </p>
      </Panel>
    </section>
  );
}

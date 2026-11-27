"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { BrandMark } from "@/components/shell/brand-mark";
import { StatusBadge } from "@/components/status-badge";
import { ChatPanel } from "@/components/claim/chat-panel";
import { ErrorState } from "@/components/ui/states";
import { useClaims } from "@/components/workspace/claims-provider";

export function CopilotWorkspace() {
  const searchParams = useSearchParams();
  const selectedClaimNumber = searchParams.get("claim");
  const { state, retry } = useClaims();
  const claims = state.kind === "ready" ? state.claims : [];
  const selectedClaim = claims.find((claim) => claim.claim_number === selectedClaimNumber);
  const guidedClaim =
    claims.find((claim) => claim.claim_number === "DEMO-0002") ?? claims[0];
  const guidedDemo = searchParams.get("tour") === "1";

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-paper md:flex-row">
      <aside className="flex max-h-[38vh] shrink-0 flex-col border-b border-ink/10 bg-paper md:h-full md:max-h-none md:w-72 md:border-b-0 md:border-r">
        <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3 md:px-5 md:py-4">
          <Link href="/claims" className="flex min-w-0 items-center gap-2.5 rounded-md">
            <BrandMark />
            <span className="truncate font-display text-xl font-bold tracking-tight">
              ClearClaim
            </span>
          </Link>
        </div>

        <div className="shrink-0 px-3 pb-3 md:px-4">
          <Link
            href="/copilot"
            replace
            className="flex min-h-11 items-center gap-2 rounded-md bg-action px-3 text-sm font-semibold text-paper hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New chat
          </Link>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between px-4 py-2 md:px-5">
            <h2 className="text-sm font-semibold">Claims</h2>
            <Link href="/claims" className="text-xs font-semibold text-action hover:underline">
              View all
            </Link>
          </div>

          {state.kind === "loading" ? (
            <p role="status" className="px-4 py-3 text-sm text-muted">
              Loading claims…
            </p>
          ) : state.kind === "error" ? (
            <p className="px-4 py-3 text-sm text-muted">Claims are unavailable.</p>
          ) : claims.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">No claims available.</p>
          ) : (
            <nav aria-label="Claim chats" className="min-h-0 md:flex-1 md:overflow-y-auto">
              <ul className="flex gap-2 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-x-hidden md:px-2">
                {claims.map((claim) => {
                  const selected = claim.claim_number === selectedClaimNumber;
                  return (
                    <li key={claim.claim_number} className="min-w-56 md:min-w-0">
                      <Link
                        href={`/copilot?claim=${encodeURIComponent(claim.claim_number)}`}
                        replace
                        scroll={false}
                        aria-current={selected ? "page" : undefined}
                        className={`block rounded-md border-l-[3px] px-3 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action ${
                          selected
                            ? "border-action bg-action/6"
                            : "border-transparent hover:bg-ink/5"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold">
                            {claim.claim_number}
                          </span>
                          <StatusBadge status={claim.effectiveStatus} />
                        </span>
                        <span className="mt-1 block truncate text-xs text-muted">
                          {claim.provider_name}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>

        <div className="hidden shrink-0 border-t border-ink/8 px-5 py-4 text-xs text-muted md:block">
          Synthetic demo data. The reviewer makes every claim decision.
        </div>
      </aside>

      <main
        id="main"
        tabIndex={-1}
        className="flex min-h-0 min-w-0 flex-1 flex-col focus:outline-none"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-ink/8 px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-semibold tracking-tight">AI copilot</h1>
            <p className="truncate text-sm text-muted">
              {selectedClaim
                ? `${selectedClaim.claim_number} · ${selectedClaim.provider_name}`
                : "Choose a claim to start or continue a chat"}
            </p>
          </div>
          {selectedClaim && (
            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <StatusBadge status={selectedClaim.effectiveStatus} />
              <Link
                href={`/claims/${encodeURIComponent(selectedClaim.claim_number)}`}
                className="min-h-11 inline-flex items-center text-sm font-semibold text-action hover:underline"
              >
                Claim details
              </Link>
            </div>
          )}
        </header>

        {state.kind === "loading" ? (
          <div className="grid min-h-0 flex-1 place-items-center">
            <p role="status" className="text-sm text-muted">
              Loading your claims…
            </p>
          </div>
        ) : state.kind === "error" ? (
          <div className="grid min-h-0 flex-1 place-items-center p-4">
            <ErrorState
              title="Claims didn't load"
              message={state.message}
              status={state.status}
              onRetry={retry}
            />
          </div>
        ) : selectedClaim ? (
          <ChatPanel
            key={`${selectedClaim.claim_number}-${guidedDemo}`}
            claimNumber={selectedClaim.claim_number}
            guidedDemo={guidedDemo}
          />
        ) : (
          <div className="flex min-h-0 flex-1 flex-col px-4 sm:px-8">
            <div className="grid flex-1 place-items-center py-8 text-center">
              <div className="max-w-md">
                <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-desk text-action">
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden
                    className="size-7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5A7.5 7.5 0 1 1 20 11.5Z" />
                    <path d="M8 11h.01M12 11h.01M16 11h.01" />
                  </svg>
                </div>
                <h2 className="font-display text-2xl font-semibold tracking-tight">
                  {claims.length === 0 ? "No claims to chat about" : "What would you like to know?"}
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {claims.length === 0
                    ? "Claims will appear here when they are ready for review."
                    : "Choose a claim from the sidebar. The copilot can explain its documents, policy checks, status, and history with citations."}
                </p>
                  {claims.length > 0 && guidedClaim && (
                    <Link
                      href={`/copilot?claim=${encodeURIComponent(guidedClaim.claim_number)}&tour=1`}
                      className="mt-5 inline-flex min-h-11 items-center rounded-md bg-action px-4 text-sm font-semibold text-paper hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                    >
                      Start a two minute walkthrough
                    </Link>
                  )}
                {claims.length === 0 && (
                  <Link
                    href="/claims"
                    className="mt-5 inline-flex min-h-11 items-center rounded-md bg-action px-4 text-sm font-semibold text-paper hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                  >
                    View claims
                  </Link>
                )}
              </div>
            </div>
            {claims.length > 0 && (
              <div className="mx-auto w-full max-w-3xl shrink-0 pb-3">
                <div className="rounded-xl bg-paper ring-1 ring-inset ring-ink/20">
                  <label htmlFor="copilot-unselected-input" className="sr-only">
                    Message the AI copilot
                  </label>
                  <textarea
                    id="copilot-unselected-input"
                    disabled
                    rows={2}
                    placeholder="Choose a claim to start chatting"
                    className="block w-full resize-none rounded-t-xl border-0 bg-transparent px-4 py-3 text-base disabled:bg-desk/40"
                  />
                  <div className="flex items-center justify-between gap-3 px-3 pb-3">
                    <p className="text-xs text-muted">Select a claim before sending a question.</p>
                    <button
                      type="button"
                      disabled
                      className="min-h-11 rounded-md bg-action px-4 text-sm font-semibold text-paper opacity-50"
                    >
                      Send
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-center text-xs text-muted">
                  Answers cite evidence. You decide what action to take.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

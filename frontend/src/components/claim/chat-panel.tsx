"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { KindLabel } from "@/components/ui/kind-label";
import {
  ApiError,
  deleteClaimChatHistory,
  listClaimChatHistory,
  streamClaimChatQuestion,
  type ChatCitation,
  type ChatHistoryResponse,
  type ChatMessage,
  type ChatStreamEvent,
} from "@/lib/api";

const HISTORY_PAGE_SIZE = 50;
const MAX_QUESTION_LENGTH = 2000;
const WALKTHROUGH_QUESTION =
  "Why does this claim need review, and what evidence supports the finding?";

function citationHref(citation: ChatCitation, claimNumber: string): string {
  const claimPath = `/claims/${encodeURIComponent(claimNumber)}`;
  if (citation.document_id && /^[\da-f-]{36}$/i.test(citation.document_id)) {
    return `${claimPath}#doc-${citation.document_id}`;
  }
  if (citation.kind === "document") return `${claimPath}#extracted`;
  if (citation.kind === "policy_clause") {
    return citation.rule_id
      ? `${claimPath}#check-${citation.rule_id}`
      : `${claimPath}#checks`;
  }
  if (citation.kind === "automated_check") {
    return citation.rule_id
      ? `${claimPath}#check-${citation.rule_id}`
      : `${claimPath}#flags`;
  }
  if (citation.kind === "claim_event") return `${claimPath}#timeline`;
  if (citation.kind === "reviewer_decision") return `${claimPath}#audit-history`;
  return `${claimPath}#filed-heading`;
}

function citationLabel(citation: ChatCitation): string {
  return [
    citation.label,
    citation.page ? `page ${citation.page}` : null,
    citation.locator,
  ]
    .filter(Boolean)
    .join(", ");
}

export function ChatPanel({
  claimNumber,
  guidedDemo = false,
}: {
  claimNumber: string;
  guidedDemo?: boolean;
}) {
  const { isLoaded, getToken } = useAuth();
  const messageId = useId();
  const transcriptRef = useRef<HTMLDivElement>(null);
  const initialScrollDone = useRef(false);
  const [history, setHistory] = useState<ChatHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    const token = await getToken();
    if (!token) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
    return listClaimChatHistory(token, claimNumber, {
      limit: HISTORY_PAGE_SIZE,
      signal,
    });
  }, [claimNumber, getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    const controller = new AbortController();
    loadHistory(controller.signal)
      .then((response) => {
        setHistory(response);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof ApiError ? cause.message : "The chat history couldn't load. Try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, isLoaded, loadHistory]);

  const refreshHistory = useCallback(async () => {
    const response = await loadHistory();
    setHistory(response);
    return response;
  }, [loadHistory]);

  const loadOlder = async () => {
    if (!history || loadingOlder) return;
    setLoadingOlder(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
      const older = await listClaimChatHistory(token, claimNumber, {
        limit: HISTORY_PAGE_SIZE,
        offset: history.messages.length,
      });
      setHistory((current) =>
        current
          ? {
              ...older,
              messages: [...older.messages, ...current.messages],
              has_more: older.has_more,
            }
          : older,
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Older chat messages couldn't load. Try again.");
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = question.trim();
    if (!content || sending) return;
    const startingTotal = history?.total ?? 0;
    setSending(true);
    setQuestion("");
    setError(null);

    const userMessage: ChatMessage = {
      id: `${messageId}-question`,
      role: "user",
      content,
      citations: [],
      suggestions: [],
      created_at: new Date().toISOString(),
    };
    const assistantMessage: ChatMessage = {
      id: `${messageId}-answer`,
      role: "assistant",
      content: "",
      citations: [],
      suggestions: [],
      created_at: new Date().toISOString(),
    };
    setHistory((current) => ({
      conversation_id: current?.conversation_id ?? null,
      messages: [...(current?.messages ?? []), userMessage, assistantMessage],
      total: current?.total ?? 0,
      has_more: current?.has_more ?? false,
    }));

    try {
      const token = await getToken();
      if (!token) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
      let completed = false;
      await streamClaimChatQuestion(token, claimNumber, content, (item: ChatStreamEvent) => {
        if (item.type === "citations") {
          setHistory((current) => current && ({
            ...current,
            messages: current.messages.map((message) =>
              message.id === assistantMessage.id ? { ...message, citations: item.citations } : message,
            ),
          }));
        } else if (item.type === "delta") {
          setHistory((current) => current && ({
            ...current,
            messages: current.messages.map((message) =>
              message.id === assistantMessage.id
                ? { ...message, content: message.content + item.text }
                : message,
            ),
          }));
        } else if (item.type === "suggestion") {
          setHistory((current) => current && ({
            ...current,
            messages: current.messages.map((message) =>
              message.id === assistantMessage.id
                ? { ...message, suggestions: [...message.suggestions, item.text] }
                : message,
            ),
          }));
        } else {
          completed = true;
        }
      });
      if (!completed) throw new ApiError("The chat answer ended before it was complete. Try again.");
      try {
        await refreshHistory();
      } catch {
        setError("The answer was saved, but chat history couldn't refresh. Reload the page to see it.");
      }
    } catch (cause) {
      let saved = false;
      try {
        const latest = await refreshHistory();
        saved =
          latest.total >= startingTotal + 2 &&
          latest.messages.some((message) => message.role === "user" && message.content === content);
      } catch {
        setHistory((current) =>
          current
            ? {
                ...current,
                messages: current.messages.filter(
                  (message) => message.id !== userMessage.id && message.id !== assistantMessage.id,
                ),
              }
            : current,
        );
      }
      if (saved) {
        setError("The answer was saved, but the live response was interrupted. The complete answer is in chat history.");
      } else {
        setQuestion(content);
        setError(cause instanceof ApiError ? cause.message : "The question couldn't be answered. Try again.");
      }
    } finally {
      setSending(false);
    }
  };

  const deleteHistory = async () => {
    setDeleting(true);
    setError(null);
    try {
      const token = await getToken();
      if (!token) throw new ApiError("Your session has ended. Sign in again to continue.", 401);
      await deleteClaimChatHistory(token, claimNumber);
      setHistory({ conversation_id: null, messages: [], total: 0, has_more: false });
      setConfirmDelete(false);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The chat history couldn't be deleted. Try again.");
    } finally {
      setDeleting(false);
    }
  };

  const messages = history?.messages ?? [];

  useEffect(() => {
    if (!transcriptRef.current) return;
    if (sending) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    } else if (!loading && !initialScrollDone.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
      initialScrollDone.current = true;
    }
  }, [history?.messages, loading, sending]);

  return (
    <section aria-labelledby="copilot-heading" className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ink/8 px-4 py-3 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="copilot-heading" className="text-sm font-semibold">AI copilot</h2>
            <KindLabel kind="automated">Suggestions only</KindLabel>
          </div>
          <p className="mt-1 text-xs text-muted">
            Answers use this claim&apos;s available evidence.
          </p>
        </div>
        {history?.messages.length ? (
          confirmDelete ? (
            <div className="flex items-center gap-2 text-sm">
              <span>Delete this chat?</span>
              <button
                type="button"
                onClick={deleteHistory}
                disabled={sending || deleting}
                className="min-h-11 font-semibold text-status-denied underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="min-h-11 font-semibold text-action underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                Keep
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={sending}
              className="min-h-11 font-semibold text-action underline underline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60"
            >
              Delete chat
            </button>
          )
        ) : null}
      </header>

      {error && (
        <div role="alert" className="shrink-0 border-b border-ink/8 bg-status-denied/6 px-4 py-3 text-sm sm:px-6">
          {error}{" "}
          {!history && (
            <button
              type="button"
              onClick={() => {
                setHistory(null);
                setLoading(true);
                setError(null);
                setAttempt((value) => value + 1);
              }}
              className="font-semibold text-action underline underline-offset-2"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {guidedDemo && (
        <aside
          aria-labelledby="guided-demo-heading"
          className="shrink-0 border-b border-ink/8 bg-desk/60 px-4 py-3 sm:px-6"
        >
          <div className="mx-auto max-w-3xl">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id="guided-demo-heading" className="text-sm font-semibold">
                Two minute walkthrough
              </h3>
              <a
                href={`/claims/${encodeURIComponent(claimNumber)}`}
                className="text-sm font-semibold text-action underline underline-offset-2"
              >
                Open claim details
              </a>
            </div>
            <ol className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
              <li className="rounded-md bg-paper px-3 py-2">
                <p className="font-semibold">1. Ask about the finding</p>
                <button
                  type="button"
                  onClick={() => setQuestion(WALKTHROUGH_QUESTION)}
                  disabled={sending || loading}
                  className="mt-1 text-left text-action underline underline-offset-2 disabled:opacity-60"
                >
                  Use the sample question
                </button>
              </li>
              <li className="rounded-md bg-paper px-3 py-2">
                <p className="font-semibold">2. Inspect the evidence</p>
                <p className="mt-1 text-muted">Open a citation to see its source text or policy clause.</p>
              </li>
              <li className="rounded-md bg-paper px-3 py-2">
                <p className="font-semibold">3. Keep the decision yours</p>
                <p className="mt-1 text-muted">Review the claim details before taking any action.</p>
              </li>
            </ol>
          </div>
        </aside>
      )}

      <div
        ref={transcriptRef}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8"
        role="log"
        aria-label="Chat messages"
        aria-live="polite"
        aria-relevant="additions text"
      >
        {loading ? (
          <p role="status" className="grid h-full place-items-center text-sm text-muted">
            Loading chat history…
          </p>
        ) : messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center px-4 text-center">
            <h3 className="font-display text-2xl font-semibold tracking-tight">
              Ask about this claim
            </h3>
            <p className="mt-2 text-sm leading-6 text-muted">
              Ask why it is waiting, what a policy check found, or which document is still
              needed. The copilot will cite the available records.
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl">
            {history?.has_more && (
              <div className="mb-6 text-center">
                <button
                  type="button"
                  onClick={loadOlder}
                  disabled={loadingOlder || sending}
                  className="min-h-11 px-3 text-sm font-semibold text-action underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:opacity-60"
                >
                  {loadingOlder ? "Loading older messages…" : "Load older messages"}
                </button>
              </div>
            )}
            <ol className="space-y-8">
              {messages.map((message) => {
                const isUser = message.role === "user";
                return (
                  <li
                    key={message.id}
                    className={isUser ? "flex justify-end" : "flex justify-start"}
                  >
                    <article
                      className={
                        isUser
                          ? "max-w-[88%] rounded-2xl bg-desk px-4 py-3 sm:max-w-[80%]"
                          : "max-w-prose"
                      }
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-sm font-semibold">
                          {isUser ? "You" : "AI copilot"}
                        </span>
                        {!isUser && <KindLabel kind="automated">Suggestion</KindLabel>}
                      </div>
                      <p className="whitespace-pre-wrap break-words text-base leading-7">
                        {message.content || (sending ? "Reviewing the available evidence…" : "")}
                      </p>
                      {message.citations.length > 0 && (
                        <div className="mt-3">
                          <p className="text-xs font-semibold text-muted">Evidence</p>
                          <ul className="mt-1 space-y-1">
                            {message.citations.map((citation) => (
                              <li key={citation.source_id} className="text-sm">
                                <a
                                  href={citationHref(citation, claimNumber)}
                                  className="text-action underline decoration-action/40 underline-offset-2 hover:decoration-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                                >
                                  {citationLabel(citation)}
                                </a>
                                {citation.excerpt && (
                                  <details className="mt-1 text-sm">
                                    <summary className="cursor-pointer font-semibold text-action">
                                      Inspect source text
                                    </summary>
                                    <blockquote className="mt-1 whitespace-pre-wrap border-l-2 border-ink/20 pl-3 text-muted">
                                      {citation.excerpt}
                                    </blockquote>
                                  </details>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {message.suggestions.length > 0 && (
                        <div className="mt-3 rounded-md bg-desk px-3 py-2">
                          <p className="text-xs font-semibold">Suggested next step</p>
                          <ul className="mt-1 list-disc space-y-1 pl-4 text-sm">
                            {message.suggestions.map((suggestion, index) => (
                              <li key={`${message.id}-suggestion-${index}`}>{suggestion}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </article>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-ink/8 bg-paper px-4 py-3 sm:px-8">
        <div className="mx-auto max-w-3xl">
          <div className="rounded-xl bg-paper ring-1 ring-inset ring-ink/20 focus-within:ring-2 focus-within:ring-action">
            <label htmlFor={`${messageId}-input`} className="sr-only">
              Message the AI copilot
            </label>
            <textarea
              id={`${messageId}-input`}
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={MAX_QUESTION_LENGTH}
              rows={2}
              disabled={sending || loading}
              aria-describedby={`${messageId}-hint ${messageId}-count`}
              className="block w-full resize-y rounded-t-xl border-0 bg-transparent px-4 py-3 text-base focus-visible:outline-none disabled:bg-desk"
              placeholder="Ask about claim status, a document, or a policy check"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
              <p id={`${messageId}-count`} className="text-xs text-muted">
                {question.length} of {MAX_QUESTION_LENGTH}
              </p>
              <button
                type="submit"
                disabled={sending || loading || !question.trim()}
                className="min-h-11 rounded-md bg-action px-4 text-sm font-semibold text-paper hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sending ? "Answering…" : "Send"}
              </button>
            </div>
          </div>
          <p id={`${messageId}-hint`} className="mt-2 text-center text-xs text-muted">
            Suggestions are not coverage decisions. Review citations before taking action.
          </p>
        </div>
      </form>
    </section>
  );
}

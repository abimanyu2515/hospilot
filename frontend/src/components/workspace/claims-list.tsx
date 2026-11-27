"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useId, useMemo, useState } from "react";

import type { ClaimStatus } from "@/lib/api";
import { STATUS, STATUS_ORDER, formatMoney, formatShortDate } from "@/lib/claims";
import type { WorkspaceClaim } from "@/lib/demo/types";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, WithClaims } from "@/components/ui/states";
import { Panel } from "@/components/ui/page-header";

const UNASSIGNED = "unassigned";

function isStatus(value: string | null): value is ClaimStatus {
  return value !== null && (STATUS_ORDER as string[]).includes(value);
}

export function ClaimsList() {
  return <WithClaims>{(claims) => <FilteredClaims claims={claims} />}</WithClaims>;
}

function FilteredClaims({ claims }: { claims: WorkspaceClaim[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const searchId = useId();
  const statusId = useId();
  const ownerId = useId();

  // Typed text is local state (instant); the URL is updated alongside it so the
  // view can be shared. Reading the input straight from the URL would lag.
  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const statusParam = params.get("status");
  const status = isStatus(statusParam) ? statusParam : "all";
  const owner = params.get("owner") ?? "all";

  // Filters live in the URL so a filtered view can be shared or bookmarked.
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (!value || value === "all") next.delete(key);
    else next.set(key, value);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const owners = useMemo(
    () =>
      Array.from(new Set(claims.flatMap((c) => (c.detail?.owner ? [c.detail.owner.name] : [])))).sort(),
    [claims],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return claims
      .filter((c) => status === "all" || c.effectiveStatus === status)
      .filter((c) => {
        if (owner === "all") return true;
        if (owner === UNASSIGNED) return !c.detail?.owner;
        return c.detail?.owner?.name === owner;
      })
      .filter(
        (c) =>
          !q ||
          [c.claim_number, c.provider_name, c.member_reference, c.procedure_code, c.diagnosis_code]
            .join(" ")
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  }, [claims, query, status, owner]);

  const filtered = query !== "" || status !== "all" || owner !== "all";
  const clearFilters = () => {
    setQuery("");
    router.replace(pathname, { scroll: false });
  };
  const fieldClass =
    "mt-1 block w-full rounded-md border-0 bg-paper px-3 py-2 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none";

  return (
    <div className="space-y-4">
      <form
        role="search"
        aria-label="Filter claims"
        onSubmit={(e) => e.preventDefault()}
        className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]"
      >
        <div>
          <label htmlFor={searchId} className="text-sm font-semibold">
            Search
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setParam("q", e.target.value);
            }}
            placeholder="Claim, provider, member reference, or code"
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor={statusId} className="text-sm font-semibold">
            Status
          </label>
          <select
            id={statusId}
            value={status}
            onChange={(e) => setParam("status", e.target.value)}
            className={fieldClass}
          >
            <option value="all">All statuses</option>
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {STATUS[s].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={ownerId} className="text-sm font-semibold">
            Owner
          </label>
          <select
            id={ownerId}
            value={owner}
            onChange={(e) => setParam("owner", e.target.value)}
            className={fieldClass}
          >
            <option value="all">Anyone</option>
            <option value={UNASSIGNED}>Unassigned</option>
            {owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      </form>

      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm text-muted">
          Showing {visible.length} of {claims.length} claims
        </p>
        {filtered && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-sm font-semibold text-action hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      <Panel>
        {visible.length === 0 ? (
          <EmptyState
            title="No claims match these filters"
            action={
              filtered
                ? { onClick: clearFilters, label: "Clear filters" }
                : undefined
            }
          >
            {filtered ? "Try a different search or status." : "Claims appear here as soon as they are received."}
          </EmptyState>
        ) : (
          <>
            {/* Table from md up */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Claims, most recently updated first</caption>
                <thead className="border-b border-ink/10 text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Claim</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Owner</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Pending action</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Last update</th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">Billed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink/8">
                  {visible.map((c) => (
                    <tr key={c.claim_number} className="group hover:bg-ink/3">
                      <th scope="row" className="px-5 py-3.5 font-normal">
                        <Link
                          href={`/claims/${c.claim_number}`}
                          className="font-display text-base font-semibold tracking-tight text-ink group-hover:underline"
                        >
                          {c.claim_number}
                        </Link>
                        <span className="block max-w-[16rem] truncate text-muted">{c.provider_name}</span>
                      </th>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={c.effectiveStatus} />
                      </td>
                      <td className="px-3 py-3.5">
                        {c.detail?.owner ? c.detail.owner.name : <span className="text-muted">Unassigned</span>}
                      </td>
                      <td className="px-3 py-3.5">{c.pendingAction}</td>
                      <td className="px-3 py-3.5 whitespace-nowrap text-muted">
                        {c.updatedAt ? formatShortDate(c.updatedAt) : "None"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold whitespace-nowrap">
                        {formatMoney(c.billed_amount, c.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cards below md */}
            <ul className="divide-y divide-ink/8 md:hidden">
              {visible.map((c) => (
                <li key={c.claim_number}>
                  <Link href={`/claims/${c.claim_number}`} className="block px-5 py-4 hover:bg-ink/3">
                    <span className="flex items-center justify-between gap-3">
                      <span className="font-display text-lg font-semibold tracking-tight">{c.claim_number}</span>
                      <StatusBadge status={c.effectiveStatus} />
                    </span>
                    <span className="mt-0.5 block truncate text-sm">{c.provider_name}</span>
                    <span className="mt-2 block text-sm">
                      <span className="text-muted">Next: </span>
                      {c.pendingAction}
                    </span>
                    <span className="mt-1 flex justify-between text-sm text-muted">
                      <span>{c.detail?.owner?.name ?? "Unassigned"}</span>
                      <span>{c.updatedAt ? `Updated ${formatShortDate(c.updatedAt)}` : ""}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
}

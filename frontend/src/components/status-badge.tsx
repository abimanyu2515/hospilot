import type { ClaimStatus } from "@/lib/api";
import { STATUS } from "@/lib/claims";

export function StatusBadge({ status }: { status: ClaimStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS[status].badge}`}
    >
      {STATUS[status].label}
    </span>
  );
}

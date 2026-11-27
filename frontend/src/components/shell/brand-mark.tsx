/**
 * ClearClaim mark: a claim-form box (drop-out red corner tick, as on a
 * CMS-1500 field) with a checkmark in ink. Decorative; the wordmark carries
 * the name for assistive technology.
 */
export function BrandMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={className}>
      <rect x="2" y="2" width="24" height="24" rx="5" className="fill-ink" />
      <path d="M2 9V7a5 5 0 0 1 5-5h2" className="stroke-dropout" strokeWidth="3" fill="none" />
      <path
        d="m8.5 14.5 3.75 3.75L19.5 10"
        className="stroke-paper"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

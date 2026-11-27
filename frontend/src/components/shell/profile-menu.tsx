"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * Profile icon that opens a menu: Profile, Settings, Sign out.
 * Follows the WAI-ARIA menu button pattern (arrow keys, Home/End, Escape).
 */
export function ProfileMenu() {
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  // Focus the first item when the menu opens; close on outside click.
  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    const focusAt = (n: number) => list[(n + list.length) % list.length]?.focus();
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusAt(i + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusAt(i - 1);
        break;
      case "Home":
        e.preventDefault();
        focusAt(0);
        break;
      case "End":
        e.preventDefault();
        focusAt(list.length - 1);
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const name = user?.fullName || user?.primaryEmailAddress?.emailAddress || "Your account";
  const initials =
    (user?.firstName?.[0] ?? "") + (user?.lastName?.[0] ?? "") ||
    user?.primaryEmailAddress?.emailAddress?.[0]?.toUpperCase() ||
    "";

  const itemClass =
    "block w-full rounded-md px-3 py-2 text-left text-sm font-medium text-ink hover:bg-ink/5 focus-visible:bg-ink/5 focus-visible:outline-offset-[-2px]";

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="grid size-10 place-items-center rounded-full hover:bg-ink/5"
      >
        <span className="sr-only">Open profile menu</span>
        {isLoaded && user?.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- Clerk-hosted avatar
          <img src={user.imageUrl} alt="" className="size-8 rounded-full ring-1 ring-ink/10" />
        ) : (
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-full bg-ink/8 text-xs font-bold text-ink"
          >
            {initials || (
              <svg viewBox="0 0 20 20" className="size-4 fill-muted">
                <circle cx="10" cy="7" r="3.5" />
                <path d="M3 17a7 7 0 0 1 14 0z" />
              </svg>
            )}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Profile"
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-12 z-40 w-60 rounded-lg bg-paper p-1.5 shadow-lg ring-1 ring-ink/10"
        >
          <div className="px-3 pb-2 pt-1.5" role="none">
            <p className="truncate text-sm font-semibold">{name}</p>
            {user?.fullName && user.primaryEmailAddress && (
              <p className="truncate text-xs text-muted">{user.primaryEmailAddress.emailAddress}</p>
            )}
          </div>
          <div className="border-t border-ink/8 pt-1.5" role="none">
            <Link href="/profile" role="menuitem" tabIndex={-1} className={itemClass} onClick={() => close(false)}>
              Profile
            </Link>
            <Link href="/settings" role="menuitem" tabIndex={-1} className={itemClass} onClick={() => close(false)}>
              Settings
            </Link>
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={signingOut}
              className={itemClass}
              onClick={() => {
                setSigningOut(true);
                void signOut({ redirectUrl: "/sign-in" });
              }}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

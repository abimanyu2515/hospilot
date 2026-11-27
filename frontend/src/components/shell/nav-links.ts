export const NAV_LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/claims", label: "Claims" },
  { href: "/copilot", label: "AI copilot" },
  { href: "/upload", label: "Upload Documents" },
  { href: "/activity", label: "Activity" },
] as const;

export function isActive(href: string, pathname: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

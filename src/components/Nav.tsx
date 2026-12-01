"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Overview", match: (p: string) => p === "/" },
  { href: "/news", label: "Latest News", match: (p: string) => p.startsWith("/news") },
  { href: "/leaders", label: "Leaders", match: (p: string) => p.startsWith("/leaders") }
];

export function Nav() {
  const p = usePathname() ?? "/";
  return (
    <nav className="main" aria-label="Main">
      {ITEMS.map(i => <Link key={i.href} href={i.href} aria-current={i.match(p) ? "page" : undefined}>{i.label}</Link>)}
    </nav>
  );
}

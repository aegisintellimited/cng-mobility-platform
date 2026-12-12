"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fuel, LogOut, ShieldCheck, Wrench, Car } from "lucide-react";

interface PortalNavProps {
  user?: {
    fullName: string;
    role: string;
    email: string;
  } | null;
}

export function PortalNav({ user }: PortalNavProps) {
  const router = useRouter();

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <header className="no-print sticky top-0 z-30 border-b border-emerald-900/10 bg-emerald-950 text-white shadow-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 text-emerald-950">
            <Fuel className="h-5 w-5" />
          </span>
          <div>
            <div className="text-sm font-bold leading-tight">CNG Mobility</div>
            <div className="text-[11px] text-emerald-300">
              72h Conversion &amp; Escrow Platform
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-2 sm:flex">
          <Link
            href="/driver"
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-900"
          >
            <Car className="h-4 w-4" /> Driver PWA
          </Link>
          <Link
            href="/workshop"
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-900"
          >
            <Wrench className="h-4 w-4" /> Workshop Portal
          </Link>
          <Link
            href="/admin"
            className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-900"
          >
            <ShieldCheck className="h-4 w-4" /> Admin &amp; Ops
          </Link>
        </nav>

        {user ? (
          <div className="flex items-center gap-3">
            <div className="hidden text-right md:block">
              <div className="text-xs font-semibold">{user.fullName}</div>
              <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                {user.role.replace("_", " ")}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1 rounded-lg bg-emerald-900 px-3 py-1.5 text-xs font-medium text-emerald-100 hover:bg-emerald-800"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        ) : (
          <Link
            href="/"
            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-400"
          >
            Sign In
          </Link>
        )}
      </div>
    </header>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Car,
  Wrench,
  ShieldCheck,
  Clock,
  Lock,
  CheckCircle2,
  ArrowRight,
} from "lucide-react";
import { PortalNav } from "@/components/PortalNav";

const DEMO_ACCOUNTS = [
  {
    label: "Driver PWA (Chinedu Okafor)",
    email: "driver@cng.ng",
    role: "DRIVER",
    target: "/driver",
    badge: "Bank-Agnostic • Bolt/inDrive",
  },
  {
    label: "Workshop Partner (AutoGas Ikeja)",
    email: "workshop@cng.ng",
    role: "WORKSHOP",
    target: "/workshop",
    badge: "4.8★ • SON/NADDC Gate",
  },
  {
    label: "Field Ops (Aburo Agent)",
    email: "fieldops@cng.ng",
    role: "FIELD_OPS",
    target: "/admin",
    badge: "Restricted RBAC",
  },
  {
    label: "Super Admin / Treasury",
    email: "admin@cng.ng",
    role: "SUPER_ADMIN",
    target: "/admin",
    badge: "Data Room • Escrow • GPS",
  },
];

export default function HomePage() {
  const router = useRouter();
  const [email, setEmail] = useState("driver@cng.ng");
  const [password, setPassword] = useState("CngDemo2026!");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function loginWith(loginEmail: string, loginPass: string, redirectTo?: string) {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      const role = data.user.role;
      if (redirectTo) {
        router.push(redirectTo);
      } else if (role === "DRIVER") {
        router.push("/driver");
      } else if (role === "WORKSHOP") {
        router.push("/workshop");
      } else {
        router.push("/admin");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-950 via-emerald-900 to-slate-950 text-white">
      <PortalNav />

      <main className="mx-auto grid max-w-7xl gap-10 px-4 py-12 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-300">
            <Clock className="h-3.5 w-3.5" />
            Strict 72-Hour Conversion &amp; Escrow Orchestration
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">
            CNG Conversion Financing for{" "}
            <span className="text-emerald-400">Bolt &amp; inDrive</span> Drivers
          </h1>
          <p className="max-w-2xl text-base text-emerald-100/80">
            Bank-agnostic onboarding with Dojah KYC &amp; Mono 6-month inflow
            validation, Paystack NIBSS e-Mandate weekly collections, SON/NADDC
            OEM serial governance, and GPS telematics protection.
          </p>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <Car className="mb-2 h-5 w-5 text-emerald-400" />
              <div className="text-sm font-semibold">Driver Mobile PWA</div>
              <p className="mt-1 text-xs text-emerald-100/70">
                Apply in minutes, e-sign Hire-Purchase/Murabaha, track OTP pickup &amp; Priority QR Pass.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <Wrench className="mb-2 h-5 w-5 text-emerald-400" />
              <div className="text-sm font-semibold">Workshop Gate</div>
              <p className="mt-1 text-xs text-emerald-100/70">
                Geo-tagged photos, VIN match, OEM whitelist serials &amp; live GPS ping required.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <ShieldCheck className="mb-2 h-5 w-5 text-emerald-400" />
              <div className="text-sm font-semibold">Treasury &amp; Ops</div>
              <p className="mt-1 text-xs text-emerald-100/70">
                PAR 7/30 Data Room KPIs, escrow release, GPS immobilizer &amp; SON/Pi-CNG audits.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/driver"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-emerald-950 hover:bg-emerald-400"
            >
              New Driver Application <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="flex items-center gap-1.5 text-xs text-emerald-200/80">
              <Lock className="h-3.5 w-3.5" /> Ring-fenced Escrow &amp; RBAC Enforced
            </span>
          </div>
        </div>

        <div className="rounded-3xl border border-white/15 bg-white p-6 text-slate-900 shadow-2xl lg:col-span-5">
          <h2 className="text-xl font-bold text-slate-900">Portal Sign In</h2>
          <p className="mt-1 text-xs text-slate-500">
            Sign in with your account or use a 1-click sandbox role below.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loginWith(email, password);
            }}
            className="mt-5 space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-200 pt-5">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              1-Click Sandbox Demo Accounts
            </div>
            <div className="grid gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => loginWith(acc.email, "CngDemo2026!", acc.target)}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-emerald-500 hover:bg-emerald-50"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {acc.label}
                    </div>
                    <div className="text-[11px] text-slate-500">{acc.email}</div>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                    {acc.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

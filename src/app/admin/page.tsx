"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  ClipboardCheck,
  Download,
  Lock,
  Printer,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import { formatNgn } from "@/lib/financing";

interface AdminOverview {
  role: "SUPER_ADMIN" | "FIELD_OPS";
  config: {
    milestone1Pct: number;
    earlySettlementRebatePct: number;
  };
  kpis: {
    totalOrders: number;
    activeLoans: number;
    totalFinancedNgn: number;
    totalCollectedNgn: number;
    escrowLockedNgn: number;
    par7Pct: number;
    par30Pct: number;
    nplPct: number;
    totalYieldPct: number;
  };
  orders: {
    id: string;
    orderCode: string;
    status: string;
    financedAmountNgn: number;
    weeklyPaymentNgn: number;
    weeksPaid: number;
    totalWeeks: number;
    daysPastDue: number;
    escrowStatus: string;
    gpsTrackerId: string | null;
    gpsImmobilized: boolean;
    driver: { fullName: string; phone: string };
    workshop: { name: string } | null;
  }[];
  workshops: {
    id: string;
    name: string;
    city: string;
    rating: number;
    status: string;
    nextAuditDate: string;
    blacklistReason: string | null;
  }[];
  oemWhitelist: {
    id: string;
    serialNumber: string;
    kitType: string;
    manufacturer: string;
    isUsed: boolean;
  }[];
}

export default function AdminDashboardPage() {
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    email: string;
  } | null>(null);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [regulatoryReport, setRegulatoryReport] = useState<Record<string, unknown> | null>(null);

  // Field Ops log form
  const [fieldLog, setFieldLog] = useState({
    orderId: "",
    actionType: "HOME_VERIFICATION",
    notes: "",
    photoUrl: "https://storage.local/home-guarantor-photo.jpg",
  });

  // OEM serial form
  const [newSerial, setNewSerial] = useState({
    serialNumber: "",
    kitType: "KIT",
    manufacturer: "BRC Gas Equipment",
    sonCertRef: "SON-CAP-2026",
    naddcRef: "NADDC-CNG-2026",
  });

  // Treasury milestone & rebate config
  const [milestone1Pct, setMilestone1Pct] = useState(60);
  const [rebatePct, setRebatePct] = useState(75);

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
    }
    const res = await fetch("/api/admin/overview");
    if (res.ok) {
      const json = (await res.json()) as AdminOverview;
      setData(json);
      if (json.config) {
        setMilestone1Pct(json.config.milestone1Pct);
        setRebatePct(json.config.earlySettlementRebatePct);
      }
      if (json.orders.length > 0 && !fieldLog.orderId) {
        setFieldLog((f) => ({ ...f, orderId: json.orders[0].id }));
      }
    }
  }, [fieldLog.orderId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isSuperAdmin = data?.role === "SUPER_ADMIN";

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        milestone1Pct,
        earlySettlementRebatePct: rebatePct,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({
      type: "ok",
      text: `Treasury policy saved: ${milestone1Pct}%/${100 - milestone1Pct}% split, ${rebatePct}% early rebate.`,
    });
    await loadData();
  }

  async function handleEscrow(orderId: string, action: "RELEASE" | "FREEZE" | "REFUND_24H") {
    const res = await fetch("/api/admin/escrow", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, action }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({ type: "ok", text: `Escrow ${action} applied.` });
    await loadData();
  }

  async function handleImmobilize(orderId: string, action: "IMMOBILIZE" | "RESTORE") {
    const res = await fetch("/api/admin/immobilize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId,
        action,
        reason: action === "IMMOBILIZE" ? "14+ days past due" : "Arrears cleared",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({ type: "ok", text: `GPS ${action} command dispatched.` });
    await loadData();
  }

  async function handleAddSerial(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/workshops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ADD_OEM_SERIAL", ...newSerial }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({ type: "ok", text: `Added ${json.serial.serialNumber} to OEM whitelist.` });
    setNewSerial((s) => ({ ...s, serialNumber: "" }));
    await loadData();
  }

  async function handleLogAudit(workshopId: string) {
    const res = await fetch("/api/admin/workshops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "LOG_AUDIT",
        workshopId,
        score: 4.7,
        findings: "Quarterly physical audit passed: SON/NADDC calibration & cylinder storage compliant.",
        passed: true,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({ type: "ok", text: "Quarterly Physical Audit logged." });
    await loadData();
  }

  async function handleBlacklist(workshopId: string) {
    const res = await fetch("/api/admin/workshops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "BLACKLIST_WORKSHOP",
        workshopId,
        reason: "Substandard non-SON cylinder detected during inspection",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setRegulatoryReport(json.regulatoryReport);
    setMessage({
      type: "ok",
      text: "Workshop blacklisted and SON/NADDC/Pi-CNG regulatory report generated.",
    });
    await loadData();
  }

  async function handleFieldOpsSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/field-ops", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fieldLog),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage({ type: "err", text: json.error });
      return;
    }
    setMessage({ type: "ok", text: `Field Ops log (${fieldLog.actionType}) recorded.` });
    setFieldLog((f) => ({ ...f, notes: "" }));
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <PortalNav user={user} />

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">
              {isSuperAdmin
                ? "Treasury, Data Room & Governance"
                : "Field Operations (Aburo) Dashboard"}
            </h1>
            <p className="text-xs text-slate-500">
              Strict RBAC active • Role:{" "}
              <strong className="text-emerald-800">{data?.role || "Loading..."}</strong>
            </p>
          </div>

          {isSuperAdmin && (
            <div className="no-print flex gap-2">
              <a
                href="/api/admin/export"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <Download className="h-3.5 w-3.5" /> Export Data Room CSV
              </a>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Export PDF Report
              </button>
            </div>
          )}
        </div>

        {data && !isSuperAdmin && (
          <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold text-amber-900">
            <Lock className="h-4 w-4 shrink-0" />
            Field Operations RBAC Restriction: Fund disbursement, Paystack settings,
            escrow overrides, and workshop blacklisting are disabled for your role.
          </div>
        )}

        {message && (
          <div
            className={`rounded-2xl p-3.5 text-xs font-semibold ${
              message.type === "ok"
                ? "border border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border border-red-300 bg-red-50 text-red-900"
            }`}
          >
            {message.text}
          </div>
        )}

        {/* Data Room KPIs */}
        {data && (
          <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Financed</div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {formatNgn(data.kpis.totalFinancedNgn)}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Collected</div>
              <div className="mt-1 text-base font-extrabold text-emerald-700">
                {formatNgn(data.kpis.totalCollectedNgn)}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Escrow Locked</div>
              <div className="mt-1 text-base font-extrabold text-amber-700">
                {formatNgn(data.kpis.escrowLockedNgn)}
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">PAR 7</div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {data.kpis.par7Pct}%
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">PAR 30</div>
              <div className="mt-1 text-base font-extrabold text-slate-900">
                {data.kpis.par30Pct}%
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">NPL %</div>
              <div className="mt-1 text-base font-extrabold text-red-700">
                {data.kpis.nplPct}%
              </div>
            </div>
            <div className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Total Yield</div>
              <div className="mt-1 text-base font-extrabold text-emerald-700">
                {data.kpis.totalYieldPct}%
              </div>
            </div>
          </div>
        )}

        {/* Orders, Escrow & Telematics Control */}
        <div className="rounded-3xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900">
            Portfolio, Escrow &amp; Telematics Control
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Order</th>
                  <th className="py-2 pr-3">Driver</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Progress</th>
                  <th className="py-2 pr-3">Escrow</th>
                  <th className="py-2 pr-3">GPS</th>
                  {isSuperAdmin && <th className="no-print py-2">Treasury Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-2.5 pr-3 font-bold text-slate-900">{o.orderCode}</td>
                    <td className="py-2.5 pr-3">
                      <div>{o.driver.fullName}</div>
                      <div className="text-[11px] text-slate-500">{o.driver.phone}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">
                        {o.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      Wk {o.weeksPaid}/{o.totalWeeks}
                      {o.daysPastDue > 0 && (
                        <span className="ml-1 text-red-600 font-bold">
                          ({o.daysPastDue}d DPD)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">{o.escrowStatus}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      {o.gpsTrackerId || "-"}
                      {o.gpsImmobilized && (
                        <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          CUT-OFF
                        </span>
                      )}
                    </td>
                    {isSuperAdmin && (
                      <td className="no-print py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() => handleEscrow(o.id, "RELEASE")}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-900 hover:bg-emerald-200"
                          >
                            <Unlock className="h-3 w-3" /> Release
                          </button>
                          <button
                            onClick={() => handleEscrow(o.id, "REFUND_24H")}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                          >
                            24h Refund
                          </button>
                          {o.gpsTrackerId && (
                            <button
                              onClick={() =>
                                handleImmobilize(
                                  o.id,
                                  o.gpsImmobilized ? "RESTORE" : "IMMOBILIZE"
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold ${
                                o.gpsImmobilized
                                  ? "bg-emerald-700 text-white"
                                  : "bg-red-100 text-red-800 hover:bg-red-200"
                              }`}
                            >
                              <Radio className="h-3 w-3" />
                              {o.gpsImmobilized ? "Restore GPS" : "Immobilize"}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Super Admin Treasury Policy Config */}
        {isSuperAdmin && (
          <form
            onSubmit={handleSaveConfig}
            className="no-print rounded-3xl bg-white p-5 shadow-sm"
          >
            <h2 className="text-sm font-extrabold text-slate-900">
              Treasury Payout Split &amp; Early Settlement Rebate Policy
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700">
                  Upfront Bay Check-In Milestone 1 (%) [50–70%]
                </label>
                <input
                  type="number"
                  min={50}
                  max={70}
                  value={milestone1Pct}
                  onChange={(e) => setMilestone1Pct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">
                  Early Settlement Unearned Markup Rebate (%) [50–100%]
                </label>
                <input
                  type="number"
                  min={50}
                  max={100}
                  value={rebatePct}
                  onChange={(e) => setRebatePct(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-700 py-2 font-bold text-white hover:bg-emerald-800"
                >
                  Save Treasury Policy
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Field Operations Log Form (Both Field Ops & Super Admin) */}
        <form
          onSubmit={handleFieldOpsSubmit}
          className="no-print rounded-3xl bg-white p-5 shadow-sm"
        >
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <ClipboardCheck className="h-4 w-4 text-emerald-700" />
            Field Operations: Physical Home/Guarantor Verification &amp; Arrears Log
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <select
              value={fieldLog.orderId}
              onChange={(e) => setFieldLog({ ...fieldLog, orderId: e.target.value })}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              {data?.orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderCode} — {o.driver.fullName}
                </option>
              ))}
            </select>
            <select
              value={fieldLog.actionType}
              onChange={(e) => setFieldLog({ ...fieldLog, actionType: e.target.value })}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="HOME_VERIFICATION">Home / Guarantor Photo</option>
              <option value="SLA_CHECK">72h Workshop SLA Check</option>
              <option value="ARREARS_FOLLOWUP">Arrears Follow-Up</option>
            </select>
            <input
              required
              placeholder="Field verification notes..."
              value={fieldLog.notes}
              onChange={(e) => setFieldLog({ ...fieldLog, notes: e.target.value })}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
            >
              Submit Field Log
            </button>
          </div>
        </form>

        {/* Super Admin Only: Workshop Governance & OEM Whitelist */}
        {isSuperAdmin && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <ShieldAlert className="h-4 w-4 text-emerald-700" />
                Workshop Governance &amp; Quarterly Audits
              </h2>
              <div className="mt-3 space-y-3">
                {data?.workshops.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {w.name} ({w.rating.toFixed(1)}★)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {w.city} • Status: <strong>{w.status}</strong> • Next Audit:{" "}
                        {new Date(w.nextAuditDate).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="no-print flex gap-1.5">
                      <button
                        onClick={() => handleLogAudit(w.id)}
                        className="rounded-lg bg-emerald-100 px-2.5 py-1 text-[10px] font-bold text-emerald-900"
                      >
                        Log Audit
                      </button>
                      {w.status !== "BLACKLISTED" && (
                        <button
                          onClick={() => handleBlacklist(w.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-red-100 px-2.5 py-1 text-[10px] font-bold text-red-800"
                        >
                          <Ban className="h-3 w-3" /> Blacklist
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {regulatoryReport && (
                <pre className="mt-4 overflow-x-auto rounded-2xl bg-slate-950 p-3 text-[11px] text-emerald-300">
                  {JSON.stringify(regulatoryReport, null, 2)}
                </pre>
              )}
            </div>

            <div className="rounded-3xl bg-white p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                SON / NADDC Approved OEM Serial Whitelist ({data?.oemWhitelist.length})
              </h2>

              <form onSubmit={handleAddSerial} className="no-print mt-3 flex gap-2">
                <input
                  required
                  placeholder="New Serial (e.g. SON-KIT-BRC-2026-099)"
                  value={newSerial.serialNumber}
                  onChange={(e) =>
                    setNewSerial({ ...newSerial, serialNumber: e.target.value })
                  }
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <select
                  value={newSerial.kitType}
                  onChange={(e) => setNewSerial({ ...newSerial, kitType: e.target.value })}
                  className="rounded-xl border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="KIT">KIT</option>
                  <option value="CYLINDER">CYLINDER</option>
                </select>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white"
                >
                  Add
                </button>
              </form>

              <div className="mt-3 max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
                {data?.oemWhitelist.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-mono font-bold text-slate-800">
                        {s.serialNumber}
                      </span>{" "}
                      <span className="text-slate-500">
                        ({s.kitType} • {s.manufacturer})
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        s.isUsed
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {s.isUsed ? "USED" : "AVAILABLE"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

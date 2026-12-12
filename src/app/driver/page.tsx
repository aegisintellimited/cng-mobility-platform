"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  CheckCircle2,
  MapPin,
  Shield,
  Sparkles,
  Upload,
  Wallet,
  KeyRound,
  AlertTriangle,
  Award,
  RefreshCw,
  Zap,
} from "lucide-react";
import { PortalNav } from "@/components/PortalNav";
import {
  calculateEarlySettlementQuote,
  calculateFinancingQuote,
  formatNgn,
} from "@/lib/financing";

interface OrderItem {
  id: string;
  orderCode: string;
  status: string;
  financedAmountNgn: number;
  depositNgn: number;
  tenureMonths: number;
  totalWeeks: number;
  weeklyPaymentNgn: number;
  totalPayableNgn: number;
  estimatedWeeklySavingsNgn: number;
  depositMethod: string;
  escrowVirtualAccount: string | null;
  bookedDate: string | null;
  jobToken: string | null;
  pickupOtp: string | null;
  sla72hDeadline: string | null;
  weeksPaid: number;
  missedWeeks: number;
  daysPastDue: number;
  earlyRebateNgn: number;
  priorityPassCode: string | null;
  lienReleaseCertCode: string | null;
  gpsImmobilized: boolean;
  workshop: {
    name: string;
    address: string;
    city: string;
    rating: number;
    latitude: number;
    longitude: number;
    phone: string;
  } | null;
  repayments: {
    id: string;
    weekNumber: number;
    dueDate: string;
    amountNgn: number;
    status: string;
    paystackRef: string | null;
  }[];
}

export default function DriverPwaPage() {
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    email: string;
  } | null>(null);
  const [orders, setOrders] = useState<OrderItem[]>([]);
  const [activeTab, setActiveTab] = useState<"dashboard" | "apply">("dashboard");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Offer & E-sign state
  const [agreementType, setAgreementType] = useState<"HIRE_PURCHASE" | "MURABAHA">("HIRE_PURCHASE");
  const [signature, setSignature] = useState("");
  const [paymentChannel, setPaymentChannel] = useState<"NIBSS_E_MANDATE" | "CARD_TOKENIZATION">("NIBSS_E_MANDATE");
  const [depositMethod, setDepositMethod] = useState<"ESCROW_VIRTUAL_ACCOUNT" | "PAY_AT_BAY_QR">("ESCROW_VIRTUAL_ACCOUNT");

  // Pickup OTP state
  const [otpInput, setOtpInput] = useState("");

  // Application form state (₦0 Pre-Screening)
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "+23480",
    password: "CngDriver2026!",
    bvn: "22334455661",
    nin: "11223344551",
    driversLicenseNo: "LSD-12345-LAG",
    plateNumber: "LND-901-AB",
    vinChassis: "1HGCM82633A009999",
    vehicleMakeModel: "Toyota Corolla 2012",
    vehicleYear: 2012,
    proofOfOwnershipRef: "LAG-POO-90012",
    guarantorName: "",
    guarantorPhone: "+23480",
    guarantorEmployer: "",
    guarantorIncomeNgn: 350000,
    guarantorRelationship: "Colleague",
    screenRecordingRef: "bolt-profile-10s-capture.mp4",
    monoCodeOrAccountId: "mono_live_demo_01",
    kitCostNgn: 1200000,
    tenureMonths: 4,
  });

  const quote = useMemo(
    () => calculateFinancingQuote(form.kitCostNgn, form.tenureMonths),
    [form.kitCostNgn, form.tenureMonths]
  );

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (!meRes.ok) {
      setUser(null);
      setActiveTab("apply");
      return;
    }
    const meData = await meRes.json();
    setUser(meData.user);

    const ordRes = await fetch("/api/driver/orders");
    if (ordRes.ok) {
      const ordData = await ordRes.json();
      setOrders(ordData.orders || []);
      if ((ordData.orders || []).length === 0) {
        setActiveTab("apply");
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/driver/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Pre-screening failed" });
        return;
      }
      setMessage({
        type: "ok",
        text: data.verification?.kycPassed
          ? `₦0 Pre-Screening Passed! Order ${data.order.orderCode} is PRE_APPROVED.`
          : `Application ${data.order.orderCode} saved as PRE_SCREENING. ${data.verification?.dojah?.details || ""}`,
      });
      await loadData();
      setActiveTab("dashboard");
    } finally {
      setLoading(false);
    }
  }

  async function handleAcceptOffer(orderId: string) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/driver/offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          agreementType,
          signature: signature || user?.fullName || "Signed",
          paymentChannel,
          depositMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "Booking failed" });
        return;
      }
      setMessage({
        type: "ok",
        text: `Escrow booked at ${data.order.workshop?.name}. Job Check-In QR: ${data.order.jobToken}`,
      });
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelRefund(orderId: string) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/driver/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, reason: "Driver cancelled before bay check-in" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error });
        return;
      }
      setMessage({
        type: "ok",
        text: "Order cancelled. Automated 24-hour full deposit refund initiated (REFUNDED_24H).",
      });
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmPickup(orderId: string) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/driver/pickup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, otp: otpInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error || "OTP verification failed" });
        return;
      }
      setMessage({
        type: "ok",
        text: `Pickup confirmed! Final escrow released & Priority Pass issued: ${data.order.priorityPassCode}`,
      });
      setOtpInput("");
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  async function handleEarlySettlement(orderId: string) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/driver/settle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error });
        return;
      }
      setMessage({
        type: "ok",
        text: `Early Settlement Complete! Rebate saved: ${formatNgn(
          data.quote.rebateAmountNgn
        )}. Lien Release: ${data.order.lienReleaseCertCode}`,
      });
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  const latestOrder = orders[0];
  const earlyQuote = latestOrder
    ? calculateEarlySettlementQuote({
        financedAmountNgn: latestOrder.financedAmountNgn,
        totalPayableNgn: latestOrder.totalPayableNgn,
        totalWeeks: latestOrder.totalWeeks,
        weeklyPaymentNgn: latestOrder.weeklyPaymentNgn,
        weeksPaid: latestOrder.weeksPaid,
        rebatePct: 75,
      })
    : null;

  return (
    <div className="min-h-screen bg-slate-100 pb-20">
      <PortalNav user={user} />

      <div className="mx-auto max-w-3xl px-4 pt-5">
        <div className="mb-5 flex gap-2 rounded-2xl bg-white p-1.5 shadow-sm">
          <button
            onClick={() => setActiveTab("dashboard")}
            className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
              activeTab === "dashboard"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            My Conversion &amp; Pass ({orders.length})
          </button>
          <button
            onClick={() => setActiveTab("apply")}
            className={`flex-1 rounded-xl py-2 text-xs font-bold transition ${
              activeTab === "apply"
                ? "bg-emerald-700 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            ₦0 Pre-Screening Application
          </button>
        </div>

        {message && (
          <div
            className={`mb-4 rounded-2xl p-3.5 text-xs font-semibold ${
              message.type === "ok"
                ? "border border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border border-red-300 bg-red-50 text-red-900"
            }`}
          >
            {message.text}
          </div>
        )}

        {activeTab === "dashboard" && (
          <div className="space-y-5">
            {!latestOrder ? (
              <div className="rounded-3xl bg-white p-8 text-center shadow-sm">
                <Sparkles className="mx-auto mb-3 h-10 w-10 text-emerald-600" />
                <h2 className="text-lg font-bold text-slate-900">
                  No Active CNG Conversion Yet
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Complete ₦0 pre-screening first—pay deposit only after approval.
                </p>
                <button
                  onClick={() => setActiveTab("apply")}
                  className="mt-4 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white"
                >
                  Start ₦0 Pre-Screening
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-3xl bg-emerald-950 p-5 text-white shadow-md">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-emerald-300">
                        Order {latestOrder.orderCode}
                      </div>
                      <h2 className="mt-0.5 text-xl font-extrabold">
                        {latestOrder.status.replace(/_/g, " ")}
                      </h2>
                    </div>
                    <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-bold text-emerald-300">
                      {formatNgn(latestOrder.weeklyPaymentNgn)}/wk
                    </span>
                  </div>

                  {latestOrder.gpsImmobilized && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-600/90 px-3 py-2 text-xs font-bold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      Vehicle engine immobilized due to {latestOrder.daysPastDue} days past due.
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/10 p-3 text-center text-xs">
                    <div>
                      <div className="text-emerald-300">Financed</div>
                      <div className="font-bold">
                        {formatNgn(latestOrder.financedAmountNgn)}
                      </div>
                    </div>
                    <div>
                      <div className="text-emerald-300">Progress</div>
                      <div className="font-bold">
                        Week {latestOrder.weeksPaid} of {latestOrder.totalWeeks}
                      </div>
                    </div>
                    <div>
                      <div className="text-emerald-300">Fuel Saved/Wk</div>
                      <div className="font-bold">
                        {formatNgn(latestOrder.estimatedWeeklySavingsNgn)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Step 2: Pre-Approved Offer, E-Sign & Escrow Deposit */}
                {latestOrder.status === "PRE_APPROVED" && (
                  <div className="rounded-3xl bg-white p-5 shadow-sm">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Wallet className="h-4 w-4 text-emerald-600" />
                      Pre-Approved! E-Sign &amp; Book Workshop Bay
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Deposit: <strong>{formatNgn(latestOrder.depositNgn)}</strong> (24h
                      full refund guaranteed if mechanical pre-check fails).
                    </p>

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-700">
                          Agreement Type
                        </label>
                        <select
                          value={agreementType}
                          onChange={(e) =>
                            setAgreementType(e.target.value as "HIRE_PURCHASE" | "MURABAHA")
                          }
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        >
                          <option value="HIRE_PURCHASE">Hire-Purchase</option>
                          <option value="MURABAHA">Murabaha (Zero-Interest)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-700">
                          Deposit Escrow Method
                        </label>
                        <select
                          value={depositMethod}
                          onChange={(e) =>
                            setDepositMethod(
                              e.target.value as "ESCROW_VIRTUAL_ACCOUNT" | "PAY_AT_BAY_QR"
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        >
                          <option value="ESCROW_VIRTUAL_ACCOUNT">
                            Escrow Virtual Account
                          </option>
                          <option value="PAY_AT_BAY_QR">Pay-at-Bay QR</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-700">
                          Weekly Mandate
                        </label>
                        <select
                          value={paymentChannel}
                          onChange={(e) =>
                            setPaymentChannel(
                              e.target.value as "NIBSS_E_MANDATE" | "CARD_TOKENIZATION"
                            )
                          }
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                        >
                          <option value="NIBSS_E_MANDATE">NIBSS e-Mandate</option>
                          <option value="CARD_TOKENIZATION">Card Tokenization</option>
                        </select>
                      </div>
                    </div>

                    <div className="mt-3">
                      <label className="text-xs font-semibold text-slate-700">
                        Digital E-Signature (Full Legal Name)
                      </label>
                      <input
                        type="text"
                        placeholder={user?.fullName || "e.g. Chinedu Okafor"}
                        value={signature}
                        onChange={(e) => setSignature(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm italic"
                      />
                    </div>

                    <button
                      disabled={loading}
                      onClick={() => handleAcceptOffer(latestOrder.id)}
                      className="mt-4 w-full rounded-xl bg-emerald-700 py-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {loading
                        ? "Locking Escrow & Booking Bay..."
                        : `E-Sign, Lock ${formatNgn(latestOrder.depositNgn)} Escrow & Book Bay`}
                    </button>
                  </div>
                )}

                {/* Workshop Booking, Job Check-In QR & Pickup OTP */}
                {latestOrder.workshop &&
                  [
                    "DEPOSIT_ESCROWED_BOOKED",
                    "BAY_CHECKED_IN",
                    "IN_CONVERSION",
                    "AWAITING_DRIVER_CONFIRMATION",
                  ].includes(latestOrder.status) && (
                    <div className="rounded-3xl bg-white p-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                            <MapPin className="h-4 w-4 text-emerald-600" />
                            Booked 4.2★+ Workshop Bay
                          </div>
                          <div className="mt-2 text-xs">
                            <div className="font-bold text-slate-900">
                              {latestOrder.workshop.name} ({latestOrder.workshop.rating}★)
                            </div>
                            <div className="text-slate-600">{latestOrder.workshop.address}</div>
                            {latestOrder.escrowVirtualAccount && (
                              <div className="mt-1 text-[11px] text-emerald-800">
                                Escrow Account: <strong>{latestOrder.escrowVirtualAccount}</strong>
                              </div>
                            )}
                            <div className="mt-2 flex flex-wrap gap-3">
                              <a
                                target="_blank"
                                rel="noreferrer"
                                href={`https://maps.google.com/?q=${latestOrder.workshop.latitude},${latestOrder.workshop.longitude}`}
                                className="font-semibold text-emerald-700 underline"
                              >
                                Google Maps
                              </a>
                              <span className="text-slate-500">
                                Pickup OTP: <strong>{latestOrder.pickupOtp}</strong>
                              </span>
                            </div>
                          </div>
                        </div>

                        {latestOrder.jobToken && (
                          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                            <QRCodeSVG value={latestOrder.jobToken} size={84} />
                            <div className="mt-1 font-mono text-[10px] font-bold text-slate-700">
                              {latestOrder.jobToken}
                            </div>
                          </div>
                        )}
                      </div>

                      {latestOrder.status === "DEPOSIT_ESCROWED_BOOKED" && (
                        <button
                          disabled={loading}
                          onClick={() => handleCancelRefund(latestOrder.id)}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-800 hover:bg-red-100"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Cancel Before Bay Check-In (24h Full Refund)
                        </button>
                      )}

                      {latestOrder.status === "AWAITING_DRIVER_CONFIRMATION" && (
                        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-950">
                            <KeyRound className="h-4 w-4 text-emerald-700" />
                            Vehicle Ready! Confirm Vehicle Pickup (OTP)
                          </div>
                          <div className="mt-3 flex gap-2">
                            <input
                              type="text"
                              maxLength={6}
                              placeholder="6-digit OTP"
                              value={otpInput}
                              onChange={(e) => setOtpInput(e.target.value)}
                              className="w-40 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-sm font-bold tracking-widest"
                            />
                            <button
                              disabled={loading}
                              onClick={() => handleConfirmPickup(latestOrder.id)}
                              className="flex-1 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                            >
                              Confirm Pickup (OTP)
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                {/* Early Settlement / Pay-Down Rebate Card */}
                {earlyQuote &&
                  ["ACTIVE_REPAYMENT", "ARREARS", "IMMOBILIZED"].includes(
                    latestOrder.status
                  ) && (
                    <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-950">
                          <Zap className="h-4 w-4 text-emerald-700" />
                          Early Settlement (Zero Penalty + {earlyQuote.rebatePct}% Rebate)
                        </div>
                        <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                          Save {formatNgn(earlyQuote.rebateAmountNgn)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-emerald-900">
                        Clear remaining {earlyQuote.remainingInstallments} weeks now for{" "}
                        <strong>{formatNgn(earlyQuote.netPayoffNgn)}</strong> (instead of{" "}
                        {formatNgn(earlyQuote.grossRemainingNgn)}) and receive your Lien
                        Release Certificate immediately.
                      </p>
                      <button
                        disabled={loading}
                        onClick={() => handleEarlySettlement(latestOrder.id)}
                        className="mt-3 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        Settle Early for {formatNgn(earlyQuote.netPayoffNgn)}
                      </button>
                    </div>
                  )}

                {/* CNG Station Priority QR Pass & Lien Release */}
                {latestOrder.priorityPassCode && (
                  <div className="rounded-3xl bg-white p-5 shadow-sm">
                    <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
                      <div>
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          <Shield className="h-3.5 w-3.5" /> CNG Station Priority Pass
                        </div>
                        <h3 className="mt-2 text-base font-extrabold text-slate-900">
                          {latestOrder.priorityPassCode}
                        </h3>
                        {latestOrder.lienReleaseCertCode && (
                          <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">
                            <Award className="h-4 w-4 text-amber-600" />
                            Lien Release Certificate: {latestOrder.lienReleaseCertCode}
                          </div>
                        )}
                      </div>
                      <div className="rounded-2xl border border-slate-200 bg-white p-3">
                        <QRCodeSVG value={latestOrder.priorityPassCode} size={112} />
                      </div>
                    </div>
                  </div>
                )}

                {latestOrder.repayments.length > 0 && (
                  <div className="rounded-3xl bg-white p-5 shadow-sm">
                    <h3 className="text-sm font-bold text-slate-900">
                      Weekly Monday Repayment Schedule
                    </h3>
                    <div className="mt-3 max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
                      {latestOrder.repayments.map((r) => (
                        <div key={r.id} className="flex items-center justify-between py-2.5">
                          <div>
                            <span className="font-bold text-slate-800">
                              Week {r.weekNumber}
                            </span>{" "}
                            <span className="text-slate-500">
                              • {new Date(r.dueDate).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold">{formatNgn(r.amountNgn)}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                r.status === "PAID" || r.status === "WAIVED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : r.status === "FAILED"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {r.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === "apply" && (
          <form
            onSubmit={handleApply}
            className="space-y-5 rounded-3xl bg-white p-5 shadow-sm sm:p-6"
          >
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                ₦0 Pre-Screening (Owner-Driver • 2008+ • 6m+ Tenure)
              </h2>
              <p className="text-xs text-slate-500">
                No upfront fee. Automated Dojah BVN/NIN/FRSC match + Mono 6-month
                Bolt/inDrive inflow scan.
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                <span>Conversion Kit Financing Calculator</span>
                <span>{formatNgn(form.kitCostNgn)}</span>
              </div>
              <input
                type="range"
                min={1050000}
                max={1300000}
                step={50000}
                value={form.kitCostNgn}
                onChange={(e) => setForm({ ...form, kitCostNgn: Number(e.target.value) })}
                className="mt-2 w-full accent-emerald-700"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {[3, 4, 6, 9, 12].map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setForm({ ...form, tenureMonths: m })}
                    className={`rounded-lg px-3 py-1 text-xs font-bold ${
                      form.tenureMonths === m
                        ? "bg-emerald-700 text-white"
                        : "bg-white text-emerald-900"
                    }`}
                  >
                    {m} Months
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-xl bg-white p-2">
                  <div className="text-slate-500">10% Deposit</div>
                  <div className="font-bold text-slate-900">{formatNgn(quote.depositNgn)}</div>
                </div>
                <div className="rounded-xl bg-white p-2">
                  <div className="text-slate-500">Weekly Debit</div>
                  <div className="font-bold text-emerald-700">
                    {formatNgn(quote.weeklyPaymentNgn)}
                  </div>
                </div>
                <div className="rounded-xl bg-white p-2">
                  <div className="text-slate-500">Fuel Savings/Wk</div>
                  <div className="font-bold text-emerald-700">
                    {formatNgn(quote.estimatedWeeklyFuelSavingsNgn)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Full Legal Name"
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                type="email"
                placeholder="Email Address"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Phone (+234...)"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                maxLength={11}
                placeholder="BVN (11 digits)"
                value={form.bvn}
                onChange={(e) => setForm({ ...form, bvn: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                maxLength={11}
                placeholder="NIN (11 digits)"
                value={form.nin}
                onChange={(e) => setForm({ ...form, nin: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Driver's License No."
                value={form.driversLicenseNo}
                onChange={(e) => setForm({ ...form, driversLicenseNo: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Plate Number"
                value={form.plateNumber}
                onChange={(e) => setForm({ ...form, plateNumber: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="VIN / Chassis Number"
                value={form.vinChassis}
                onChange={(e) => setForm({ ...form, vinChassis: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Vehicle Make & Model"
                value={form.vehicleMakeModel}
                onChange={(e) => setForm({ ...form, vehicleMakeModel: e.target.value })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                type="number"
                placeholder="Vehicle Year (2008+)"
                value={form.vehicleYear}
                onChange={(e) => setForm({ ...form, vehicleYear: Number(e.target.value) })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Proof of Ownership Ref"
                value={form.proofOfOwnershipRef}
                onChange={(e) =>
                  setForm({ ...form, proofOfOwnershipRef: e.target.value })
                }
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs sm:col-span-2"
              />
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 text-xs font-bold text-slate-800">
                Salaried Guarantor Details
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="Guarantor Full Name"
                  value={form.guarantorName}
                  onChange={(e) => setForm({ ...form, guarantorName: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Guarantor Phone"
                  value={form.guarantorPhone}
                  onChange={(e) => setForm({ ...form, guarantorPhone: e.target.value })}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Guarantor Employer"
                  value={form.guarantorEmployer}
                  onChange={(e) =>
                    setForm({ ...form, guarantorEmployer: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  placeholder="Monthly Income (NGN)"
                  value={form.guarantorIncomeNgn}
                  onChange={(e) =>
                    setForm({ ...form, guarantorIncomeNgn: Number(e.target.value) })
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Upload className="h-3.5 w-3.5 text-emerald-700" />
                Bolt/inDrive 10s Recording &amp; Mono 6-Month Scan
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  placeholder="10s Screen Recording Ref"
                  value={form.screenRecordingRef}
                  onChange={(e) =>
                    setForm({ ...form, screenRecordingRef: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Mono Bank Account ID"
                  value={form.monoCodeOrAccountId}
                  onChange={(e) =>
                    setForm({ ...form, monoCodeOrAccountId: e.target.value })
                  }
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {loading ? "Running ₦0 Pre-Screening..." : "Submit ₦0 Pre-Screening"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

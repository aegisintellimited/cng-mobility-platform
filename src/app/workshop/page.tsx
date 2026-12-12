"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Radio,
  Star,
  Wrench,
} from "lucide-react";
import { PortalNav } from "@/components/PortalNav";

interface WorkshopJob {
  id: string;
  orderCode: string;
  jobToken: string | null;
  status: string;
  sla72hDeadline: string | null;
  driver: {
    fullName: string;
    phone: string;
    driverProfile: {
      plateNumber: string;
      vinChassis: string;
      vehicleMakeModel: string;
      vehicleYear: number;
    } | null;
  };
}

interface WorkshopInfo {
  id: string;
  name: string;
  address: string;
  rating: number;
  totalJobs: number;
  status: string;
  nextAuditDate: string;
}

export default function WorkshopPortalPage() {
  const [user, setUser] = useState<{
    fullName: string;
    role: string;
    email: string;
  } | null>(null);
  const [workshop, setWorkshop] = useState<WorkshopInfo | null>(null);
  const [jobs, setJobs] = useState<WorkshopJob[]>([]);
  const [availableSerials, setAvailableSerials] = useState<
    { serialNumber: string; kitType: string; manufacturer: string }[]
  >([]);
  const [selectedJob, setSelectedJob] = useState<WorkshopJob | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  // Verification gate form
  const [gate, setGate] = useState({
    prePhotoUrl: "https://storage.local/pre-conversion-geo.jpg",
    postPhotoUrl: "https://storage.local/post-conversion-geo.jpg",
    lat: 6.6018,
    lng: 3.3515,
    verifiedVin: "",
    kitSerialNumber: "",
    cylinderSerialNumber: "",
    gpsTrackerId: "GPS-TRK-2026-881",
  });

  const loadData = useCallback(async () => {
    const meRes = await fetch("/api/auth/me");
    if (meRes.ok) {
      const me = await meRes.json();
      setUser(me.user);
    }
    const res = await fetch("/api/workshop/jobs");
    if (res.ok) {
      const data = await res.json();
      setWorkshop(data.workshop);
      setJobs(data.jobs || []);
      setAvailableSerials(data.availableSerials || []);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleStartJob(jobId: string) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/workshop/jobs/${jobId}/start`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error });
        return;
      }
      setMessage({ type: "ok", text: `Job ${data.order.orderCode} moved to IN_CONVERSION.` });
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteGate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJob) return;
    setLoading(true);
    setMessage(null);
    try {
      const nowIso = new Date().toISOString();
      const res = await fetch(`/api/workshop/jobs/${selectedJob.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prePhotos: [{ url: gate.prePhotoUrl, lat: gate.lat, lng: gate.lng, capturedAt: nowIso }],
          postPhotos: [{ url: gate.postPhotoUrl, lat: gate.lat, lng: gate.lng, capturedAt: nowIso }],
          verifiedVin: gate.verifiedVin,
          kitSerialNumber: gate.kitSerialNumber,
          cylinderSerialNumber: gate.cylinderSerialNumber,
          gpsTrackerId: gate.gpsTrackerId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: "err", text: data.error });
        return;
      }
      setMessage({
        type: "ok",
        text: `Verification Gate Passed! ${selectedJob.orderCode} is now AWAITING_DRIVER_CONFIRMATION.`,
      });
      setSelectedJob(null);
      await loadData();
    } finally {
      setLoading(false);
    }
  }

  function hoursRemaining(deadline: string | null): string {
    if (!deadline) return "72h SLA";
    const diff = new Date(deadline).getTime() - Date.now();
    const hrs = Math.max(0, Math.round(diff / (1000 * 60 * 60)));
    return `${hrs}h left`;
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-16">
      <PortalNav user={user} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-6">
        {workshop && (
          <div className="grid gap-4 rounded-3xl bg-white p-5 shadow-sm sm:grid-cols-4">
            <div className="sm:col-span-2">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Certified Partner Workshop
              </div>
              <h1 className="mt-1 text-xl font-extrabold text-slate-900">
                {workshop.name}
              </h1>
              <p className="text-xs text-slate-500">{workshop.address}</p>
            </div>
            <div className="rounded-2xl bg-amber-50 p-3.5 text-center">
              <div className="flex items-center justify-center gap-1 text-lg font-extrabold text-amber-700">
                <Star className="h-5 w-5 fill-amber-500 text-amber-500" />
                {workshop.rating.toFixed(1)} / 5.0
              </div>
              <div className="text-[11px] font-medium text-amber-900">
                Live Scorecard ({workshop.totalJobs} jobs)
              </div>
            </div>
            <div className="rounded-2xl bg-emerald-50 p-3.5 text-center">
              <div className="text-sm font-extrabold text-emerald-800">
                {new Date(workshop.nextAuditDate).toLocaleDateString()}
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-emerald-700">
                Next Quarterly Audit
              </div>
            </div>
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

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Job Queue */}
          <div className="space-y-3 lg:col-span-7">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Wrench className="h-4 w-4 text-emerald-700" />
              Assigned Conversion Job Queue ({jobs.length})
            </h2>

            {jobs.map((job) => (
              <div
                key={job.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs font-bold text-emerald-700">
                      {job.orderCode} • {job.jobToken || "NO TOKEN"}
                    </div>
                    <div className="text-sm font-extrabold text-slate-900">
                      {job.driver.fullName} — {job.driver.driverProfile?.vehicleMakeModel}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      Plate: <strong>{job.driver.driverProfile?.plateNumber}</strong> • VIN:{" "}
                      <span className="font-mono">{job.driver.driverProfile?.vinChassis}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-800">
                      {job.status}
                    </span>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[11px] font-semibold text-amber-700">
                      <Clock className="h-3 w-3" /> {hoursRemaining(job.sla72hDeadline)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {job.status === "APPROVED_ESCROW_LOCKED" && (
                    <button
                      disabled={loading}
                      onClick={() => handleStartJob(job.id)}
                      className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      Check-In Vehicle &amp; Start Conversion
                    </button>
                  )}
                  {job.status === "IN_CONVERSION" && (
                    <button
                      onClick={() => {
                        setSelectedJob(job);
                        setGate((g) => ({
                          ...g,
                          verifiedVin: job.driver.driverProfile?.vinChassis || "",
                          kitSerialNumber:
                            availableSerials.find((s) => s.kitType === "KIT")?.serialNumber || "",
                          cylinderSerialNumber:
                            availableSerials.find((s) => s.kitType === "CYLINDER")?.serialNumber ||
                            "",
                        }));
                      }}
                      className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700"
                    >
                      Open Completion &amp; Verification Gate
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Completion & Verification Gate */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleCompleteGate}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Completion &amp; Verification Gate
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {selectedJob
                  ? `Submitting verification for ${selectedJob.orderCode}`
                  : "Select an IN_CONVERSION job from the queue to submit verification."}
              </p>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <label className="flex items-center gap-1 font-semibold text-slate-700">
                    <Camera className="h-3.5 w-3.5" /> Pre-Conversion Geo-Tagged Photo URL
                  </label>
                  <input
                    required
                    value={gate.prePhotoUrl}
                    onChange={(e) => setGate({ ...gate, prePhotoUrl: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-semibold text-slate-700">
                    <Camera className="h-3.5 w-3.5" /> Post-Conversion Geo-Tagged Photo URL
                  </label>
                  <input
                    required
                    value={gate.postPhotoUrl}
                    onChange={(e) => setGate({ ...gate, postPhotoUrl: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700">
                    Verified VIN / Chassis Match
                  </label>
                  <input
                    required
                    placeholder="Must match registered VIN"
                    value={gate.verifiedVin}
                    onChange={(e) => setGate({ ...gate, verifiedVin: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-semibold text-slate-700">
                    <Cpu className="h-3.5 w-3.5" /> SON/NADDC Approved Kit Serial
                  </label>
                  <input
                    required
                    placeholder="e.g. SON-KIT-BRC-2026-002"
                    value={gate.kitSerialNumber}
                    onChange={(e) => setGate({ ...gate, kitSerialNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-semibold text-slate-700">
                    <Cpu className="h-3.5 w-3.5" /> SON/NADDC Approved Cylinder Serial
                  </label>
                  <input
                    required
                    placeholder="e.g. SON-CYL-FAB-2026-102"
                    value={gate.cylinderSerialNumber}
                    onChange={(e) =>
                      setGate({ ...gate, cylinderSerialNumber: e.target.value })
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 font-semibold text-slate-700">
                    <Radio className="h-3.5 w-3.5" /> Live GPS Tracker ID (Pinged on Submit)
                  </label>
                  <input
                    required
                    value={gate.gpsTrackerId}
                    onChange={(e) => setGate({ ...gate, gpsTrackerId: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={!selectedJob || loading}
                className="mt-4 w-full rounded-xl bg-emerald-700 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {loading
                  ? "Validating OEM Whitelist & GPS Ping..."
                  : "Verify & Mark Ready for Driver Pickup"}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

export interface MonoInflowScanResult {
  accountId: string;
  avgMonthlyInflowNgn: number;
  tenureMonths: number;
  boltIndriveDetected: boolean;
  sixMonthTotalNgn: number;
  eligible: boolean;
  providerRef: string;
}

export async function scanBankInflowsWithMono(
  monoCodeOrAccountId: string
): Promise<MonoInflowScanResult> {
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.MONO_SECRET_KEY) {
    const res = await fetch(
      `${process.env.MONO_BASE_URL || "https://api.withmono.com"}/v2/accounts/${encodeURIComponent(monoCodeOrAccountId)}/income`,
      {
        headers: {
          "mono-sec-key": process.env.MONO_SECRET_KEY,
        },
      }
    );
    if (!res.ok) {
      throw new Error(`Mono live income scan failed: ${res.status}`);
    }
    const data = (await res.json()) as {
      data?: { average_monthly_income?: number };
    };
    const avg = Math.round((data?.data?.average_monthly_income ?? 0) / 100);
    return {
      accountId: monoCodeOrAccountId,
      avgMonthlyInflowNgn: avg,
      tenureMonths: 6,
      boltIndriveDetected: avg >= 250_000,
      sixMonthTotalNgn: avg * 6,
      eligible: avg >= 250_000,
      providerRef: `mono_live_${Date.now()}`,
    };
  }

  // Sandbox deterministic adapter:
  // Passing "low_income" or "new_driver" simulates an ineligible driver
  if (
    monoCodeOrAccountId.toLowerCase().includes("low_income") ||
    monoCodeOrAccountId.toLowerCase().includes("new_driver")
  ) {
    const isNew = monoCodeOrAccountId.toLowerCase().includes("new_driver");
    return {
      accountId: monoCodeOrAccountId,
      avgMonthlyInflowNgn: isNew ? 400_000 : 140_000,
      tenureMonths: isNew ? 3 : 6,
      boltIndriveDetected: isNew,
      sixMonthTotalNgn: isNew ? 1_200_000 : 840_000,
      eligible: false,
      providerRef: `mono_sbx_fail_${Date.now()}`,
    };
  }

  return {
    accountId: monoCodeOrAccountId || `mono_acct_${Date.now()}`,
    avgMonthlyInflowNgn: 520_000,
    tenureMonths: 8,
    boltIndriveDetected: true,
    sixMonthTotalNgn: 3_120_000,
    eligible: true,
    providerRef: `mono_sbx_${Date.now()}`,
  };
}

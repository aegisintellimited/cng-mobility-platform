export interface PaystackMandateResult {
  mandateCode: string;
  authCode: string;
  channel: "NIBSS_E_MANDATE" | "CARD_TOKENIZATION";
  depositRef: string;
  active: boolean;
}

export interface PaystackDebitResult {
  success: boolean;
  reference: string;
  amountNgn: number;
  failureReason?: string;
}

export async function setupPaystackMandateAndDeposit(params: {
  email: string;
  depositNgn: number;
  channel: "NIBSS_E_MANDATE" | "CARD_TOKENIZATION";
}): Promise<PaystackMandateResult> {
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.PAYSTACK_SECRET_KEY) {
    const res = await fetch(
      `${process.env.PAYSTACK_BASE_URL || "https://api.paystack.co"}/transaction/initialize`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: params.email,
          amount: params.depositNgn * 100,
          channels:
            params.channel === "NIBSS_E_MANDATE"
              ? ["direct_debit", "bank"]
              : ["card"],
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`Paystack live init failed: ${res.status}`);
    }
    const json = (await res.json()) as { data?: { reference?: string } };
    return {
      mandateCode: `MDT_${Date.now()}`,
      authCode: `AUTH_${Date.now()}`,
      channel: params.channel,
      depositRef: json?.data?.reference || `PS_${Date.now()}`,
      active: true,
    };
  }

  return {
    mandateCode: `MDT_SBX_${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    authCode: `AUTH_SBX_${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    channel: params.channel,
    depositRef: `PS_DEP_${Date.now()}`,
    active: true,
  };
}

export async function chargeWeeklyMandate(params: {
  email: string;
  authCode: string;
  amountNgn: number;
  orderCode: string;
  weekNumber: number;
  simulateFailure?: boolean;
}): Promise<PaystackDebitResult> {
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.PAYSTACK_SECRET_KEY) {
    const res = await fetch(
      `${process.env.PAYSTACK_BASE_URL || "https://api.paystack.co"}/transaction/charge_authorization`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: params.email,
          authorization_code: params.authCode,
          amount: params.amountNgn * 100,
          reference: `${params.orderCode}-W${params.weekNumber}-${Date.now()}`,
        }),
      }
    );
    const data = (await res.json()) as {
      status?: boolean;
      data?: { status?: string; reference?: string; gateway_response?: string };
    };
    const ok = res.ok && data?.data?.status === "success";
    return {
      success: ok,
      reference: data?.data?.reference || `PS_LIVE_${Date.now()}`,
      amountNgn: params.amountNgn,
      failureReason: ok ? undefined : data?.data?.gateway_response || "Charge failed",
    };
  }

  if (params.simulateFailure) {
    return {
      success: false,
      reference: `PS_FAIL_${params.orderCode}_W${params.weekNumber}_${Date.now()}`,
      amountNgn: params.amountNgn,
      failureReason: "Insufficient funds in NIBSS/Card mandate",
    };
  }

  return {
    success: true,
    reference: `PS_SBX_${params.orderCode}_W${params.weekNumber}_${Date.now()}`,
    amountNgn: params.amountNgn,
  };
}

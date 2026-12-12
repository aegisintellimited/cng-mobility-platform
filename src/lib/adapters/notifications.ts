export interface NotificationPayload {
  toPhone?: string;
  toEmail?: string;
  subject: string;
  message: string;
}

export async function sendSmsAndEmail(
  payload: NotificationPayload
): Promise<{ smsSent: boolean; emailSent: boolean }> {
  const mode = process.env.ADAPTER_MODE || "sandbox";
  let smsSent = false;
  let emailSent = false;

  if (mode === "live") {
    if (payload.toPhone && process.env.TERMII_API_KEY) {
      await fetch("https://api.ng.termii.com/api/sms/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: payload.toPhone,
          from: process.env.TERMII_SENDER_ID || "CNGMobility",
          sms: payload.message,
          type: "plain",
          channel: "generic",
          api_key: process.env.TERMII_API_KEY,
        }),
      });
      smsSent = true;
    }
    if (payload.toEmail && process.env.RESEND_API_KEY) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "noreply@cng.yourdomain.com",
          to: [payload.toEmail],
          subject: payload.subject,
          text: payload.message,
        }),
      });
      emailSent = true;
    }
    return { smsSent, emailSent };
  }

  console.log(
    `[NOTIFY-SANDBOX] Phone=${payload.toPhone ?? "-"} Email=${payload.toEmail ?? "-"} | ${payload.subject}: ${payload.message}`
  );
  return {
    smsSent: Boolean(payload.toPhone),
    emailSent: Boolean(payload.toEmail),
  };
}

export interface GpsPingResult {
  trackerId: string;
  online: boolean;
  latitude: number;
  longitude: number;
  ignitionOn: boolean;
  immobilized: boolean;
  pingedAt: string;
}

export async function verifyGpsTrackerPing(
  trackerId: string
): Promise<GpsPingResult> {
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.GPS_API_URL && process.env.GPS_API_KEY) {
    const res = await fetch(
      `${process.env.GPS_API_URL}/devices/${encodeURIComponent(trackerId)}/ping`,
      {
        headers: {
          "x-api-key": process.env.GPS_API_KEY,
        },
      }
    );
    if (!res.ok) {
      throw new Error(`GPS ping failed: ${res.status}`);
    }
    return (await res.json()) as GpsPingResult;
  }

  // Sandbox: tracker IDs starting with "OFFLINE" simulate dead GPS
  const isOffline = trackerId.toUpperCase().startsWith("OFFLINE");
  return {
    trackerId,
    online: !isOffline,
    latitude: 6.5244,
    longitude: 3.3792,
    ignitionOn: !isOffline,
    immobilized: false,
    pingedAt: new Date().toISOString(),
  };
}

export async function triggerRemoteImmobilizer(params: {
  trackerId: string;
  action: "IMMOBILIZE" | "RESTORE";
  reason: string;
}): Promise<{ success: boolean; commandId: string; immobilized: boolean }> {
  const mode = process.env.ADAPTER_MODE || "sandbox";

  if (mode === "live" && process.env.GPS_API_URL && process.env.GPS_API_KEY) {
    const res = await fetch(
      `${process.env.GPS_API_URL}/devices/${encodeURIComponent(params.trackerId)}/command`,
      {
        method: "POST",
        headers: {
          "x-api-key": process.env.GPS_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          command: params.action === "IMMOBILIZE" ? "CUT_ENGINE" : "RESTORE_ENGINE",
          reason: params.reason,
        }),
      }
    );
    if (!res.ok) {
      throw new Error(`GPS immobilizer command failed: ${res.status}`);
    }
  }

  console.log(
    `[GPS-${mode.toUpperCase()}] ${params.action} tracker=${params.trackerId} reason="${params.reason}"`
  );

  return {
    success: true,
    commandId: `GPS_CMD_${Date.now()}`,
    immobilized: params.action === "IMMOBILIZE",
  };
}

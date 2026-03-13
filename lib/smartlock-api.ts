const AP_BASE_URL = "http://192.168.4.1";
const REQUEST_TIMEOUT_MS = 8000;

type PairStartResponse = {
  ok: boolean;
  ttl: number;
};

type PairVerifyResponse = {
  deviceId: string;
  deviceKey: string;
};

export type DeviceStatusResponse = {
  locked: boolean;
  night: boolean;
  autolock: number;
  autolockEnabled: boolean;
  obstacleLockEnabled: boolean;
  temp: number;
  hum: number;
  connected: boolean;
  sta_ip: string;
  rssi: number;
  pinSet: boolean;
  pinPreview?: string;
};

export type WifiScanItem = {
  ssid: string;
  rssi: number;
  open: boolean;
};

export type HistoryItem = {
  time: string;
  msg: string;
};

export type ConnectionMode = "ap" | "lan" | "cloud";

export function normalizeBaseUrl(baseUrl?: string | null) {
  const raw = (baseUrl || AP_BASE_URL).trim();
  return raw.replace(/\/+$/, "");
}

export function apBaseUrl() {
  return AP_BASE_URL;
}

export function lanBaseUrl(ip?: string | null) {
  if (!ip?.trim()) return "";
  const cleanIp = ip
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  return `http://${cleanIp}`;
}

export function detectConnectionMode(baseUrl?: string | null): ConnectionMode {
  const normalized = normalizeBaseUrl(baseUrl);

  if (normalized.includes("192.168.4.1")) {
    return "ap";
  }

  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    return "lan";
  }

  return "cloud";
}

export function getNextBaseUrlFromStatus(
  currentBaseUrl: string,
  status: Pick<DeviceStatusResponse, "connected" | "sta_ip">,
) {
  if (status.connected && status.sta_ip?.trim()) {
    return lanBaseUrl(status.sta_ip);
  }

  return apBaseUrl();
}

async function parseResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");

  const data = isJson ? await res.json() : await res.text();

  if (!res.ok) {
    const message =
      typeof data === "string"
        ? data
        : data?.message || data?.error || "Request failed";
    throw new Error(message);
  }

  return data as T;
}

function authHeaders(deviceKey: string, json = false): HeadersInit {
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    "X-DEVICE-KEY": deviceKey,
  };
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error: any) {
    if (error?.name === "AbortError") {
      throw new Error("Request timed out. Check your Wi-Fi connection.");
    }

    throw new Error(error?.message || "Request failed");
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const url = `${normalizeBaseUrl(baseUrl)}${path}`;
  const res = await fetchWithTimeout(url, init);
  return parseResponse<T>(res);
}

export async function pairStart(baseUrl: string) {
  return request<PairStartResponse>(baseUrl, "/api/pair/start", {
    method: "POST",
  });
}

export async function pairVerify(baseUrl: string, code: string) {
  return request<PairVerifyResponse>(baseUrl, "/api/pair/verify", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ code }),
  });
}

export async function setPin(baseUrl: string, deviceKey: string, pin: string) {
  return request<string>(baseUrl, "/api/pin/set", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ pin }),
  });
}

export async function changePin(
  baseUrl: string,
  deviceKey: string,
  currentPin: string,
  newPin: string,
) {
  return request<string>(baseUrl, "/api/pin/change", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ currentPin, newPin }),
  });
}

export async function getStatus(baseUrl: string, deviceKey: string) {
  return request<DeviceStatusResponse>(baseUrl, "/api/status", {
    method: "GET",
    headers: authHeaders(deviceKey),
  });
}

export async function lockDevice(baseUrl: string, deviceKey: string) {
  return request<string>(baseUrl, "/api/lock", {
    method: "POST",
    headers: authHeaders(deviceKey),
  });
}

export async function unlockDevice(baseUrl: string, deviceKey: string) {
  return request<string>(baseUrl, "/api/unlock", {
    method: "POST",
    headers: authHeaders(deviceKey),
  });
}

export async function setAutolockEnabled(
  baseUrl: string,
  deviceKey: string,
  enabled: boolean,
) {
  return request<string>(baseUrl, "/api/settings/autolock-enable", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ enabled }),
  });
}

export async function setObstacleEnabled(
  baseUrl: string,
  deviceKey: string,
  enabled: boolean,
) {
  return request<string>(baseUrl, "/api/settings/obstacle-enable", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ enabled }),
  });
}

export async function setAutolockSeconds(
  baseUrl: string,
  deviceKey: string,
  sec: number,
) {
  return request<string>(baseUrl, "/api/settings/autolock", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ sec }),
  });
}

export async function getWifiStatus(baseUrl: string, deviceKey: string) {
  return request<string>(baseUrl, "/api/wifi", {
    method: "GET",
    headers: authHeaders(deviceKey),
  });
}

export async function scanWifi(baseUrl: string, deviceKey: string) {
  return request<WifiScanItem[]>(baseUrl, "/api/wifi/scan", {
    method: "GET",
    headers: authHeaders(deviceKey),
  });
}

export async function saveWifi(
  baseUrl: string,
  deviceKey: string,
  ssid: string,
  pass: string,
) {
  return request<string>(baseUrl, "/api/wifi/save", {
    method: "POST",
    headers: authHeaders(deviceKey, true),
    body: JSON.stringify({ ssid, pass }),
  });
}

export async function clearWifi(baseUrl: string, deviceKey: string) {
  return request<string>(baseUrl, "/api/wifi/clear", {
    method: "POST",
    headers: authHeaders(deviceKey),
  });
}

export async function getHistory(baseUrl: string, deviceKey: string) {
  return request<HistoryItem[]>(baseUrl, "/api/history", {
    method: "GET",
    headers: authHeaders(deviceKey),
  });
}

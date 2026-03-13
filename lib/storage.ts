import { SmartLockDevice } from "@/types/device";
import AsyncStorage from "@react-native-async-storage/async-storage";

const DEVICES_KEY = "smartlock.devices";
const ACTIVE_DEVICE_ID_KEY = "smartlock.activeDeviceId";
const HISTORY_SESSIONS_KEY = "smartlock.history.sessions";
const HISTORY_ACTIONS_KEY = "smartlock.history.actions";

export type StoredHistoryLogItem = {
  time: string;
  msg: string;
};

export type StoredHistorySession = {
  id: string;
  deviceId: string;
  dayKey: string; // YYYY-MM-DD based on phone local date
  sessionNumber: number;
  recordedAt: string; // first time app saw this session
  updatedAt: string; // last time app refreshed this session
  newestLogSeconds: number;
  logs: StoredHistoryLogItem[];
};

export type StoredHistoryAction = {
  id: string;
  deviceId: string;
  type: "lock" | "unlock" | "pin-change" | "other";
  title: string;
  color: "red" | "green" | "neutral";
  recordedAt: string;
};

function isValidConnectionMode(value: unknown) {
  return value === "ap" || value === "lan" || value === "cloud";
}

function isValidSmartLockDevice(value: unknown): value is SmartLockDevice {
  if (!value || typeof value !== "object") return false;

  const device = value as Record<string, unknown>;

  if (typeof device.id !== "string") return false;
  if (typeof device.name !== "string") return false;
  if (typeof device.baseUrl !== "string") return false;
  if (typeof device.deviceId !== "string") return false;
  if (typeof device.deviceKey !== "string") return false;
  if (typeof device.pinSet !== "boolean") return false;
  if (typeof device.createdAt !== "string") return false;

  if (device.cloudId !== undefined && typeof device.cloudId !== "string") {
    return false;
  }

  if (
    device.lastSeenAt !== undefined &&
    typeof device.lastSeenAt !== "string"
  ) {
    return false;
  }

  if (
    device.lastConnectionMode !== undefined &&
    !isValidConnectionMode(device.lastConnectionMode)
  ) {
    return false;
  }

  if (device.homeSsid !== undefined && typeof device.homeSsid !== "string") {
    return false;
  }

  return true;
}

export async function loadDevices(): Promise<SmartLockDevice[]> {
  try {
    const raw = await AsyncStorage.getItem(DEVICES_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.filter(isValidSmartLockDevice);
  } catch (error) {
    console.log("loadDevices error:", error);
    return [];
  }
}

export async function saveDevices(devices: SmartLockDevice[]) {
  try {
    await AsyncStorage.setItem(DEVICES_KEY, JSON.stringify(devices));
  } catch (error) {
    console.log("saveDevices error:", error);
  }
}

export async function loadActiveDeviceId(): Promise<string | null> {
  try {
    const value = await AsyncStorage.getItem(ACTIVE_DEVICE_ID_KEY);
    return value ?? null;
  } catch (error) {
    console.log("loadActiveDeviceId error:", error);
    return null;
  }
}

export async function saveActiveDeviceId(id: string | null) {
  try {
    if (!id) {
      await AsyncStorage.removeItem(ACTIVE_DEVICE_ID_KEY);
      return;
    }

    await AsyncStorage.setItem(ACTIVE_DEVICE_ID_KEY, id);
  } catch (error) {
    console.log("saveActiveDeviceId error:", error);
  }
}

function getDayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseUptimeToSeconds(value?: string) {
  if (!value) return 0;
  const parts = value.split(":").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return 0;
  }

  const [hours, minutes, seconds] = parts;
  return hours * 3600 + minutes * 60 + seconds;
}

async function loadHistorySessions(): Promise<StoredHistorySession[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_SESSIONS_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredHistorySession[]) : [];
  } catch (error) {
    console.log("loadHistorySessions error:", error);
    return [];
  }
}

async function saveHistorySessions(sessions: StoredHistorySession[]) {
  try {
    await AsyncStorage.setItem(HISTORY_SESSIONS_KEY, JSON.stringify(sessions));
  } catch (error) {
    console.log("saveHistorySessions error:", error);
  }
}

async function loadHistoryActions(): Promise<StoredHistoryAction[]> {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_ACTIONS_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredHistoryAction[]) : [];
  } catch (error) {
    console.log("loadHistoryActions error:", error);
    return [];
  }
}

async function saveHistoryActions(actions: StoredHistoryAction[]) {
  try {
    await AsyncStorage.setItem(HISTORY_ACTIONS_KEY, JSON.stringify(actions));
  } catch (error) {
    console.log("saveHistoryActions error:", error);
  }
}

export async function getStoredSessionsForDevice(deviceId: string) {
  const sessions = await loadHistorySessions();
  return sessions
    .filter((session) => session.deviceId === deviceId)
    .sort(
      (a, b) =>
        new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
    );
}

export async function getStoredActionsForDevice(deviceId: string) {
  const actions = await loadHistoryActions();
  return actions
    .filter((action) => action.deviceId === deviceId)
    .sort(
      (a, b) =>
        new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
    );
}

export async function recordAppHistoryAction(
  deviceId: string,
  action: Omit<StoredHistoryAction, "id" | "deviceId" | "recordedAt"> & {
    recordedAt?: string;
  },
) {
  const actions = await loadHistoryActions();
  const next: StoredHistoryAction = {
    id: `${deviceId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    deviceId,
    type: action.type,
    title: action.title,
    color: action.color,
    recordedAt: action.recordedAt || new Date().toISOString(),
  };

  actions.push(next);
  await saveHistoryActions(actions);
  return next;
}

export async function upsertDeviceHistorySession(
  deviceId: string,
  logs: StoredHistoryLogItem[],
) {
  const sessions = await loadHistorySessions();
  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = getDayKey(now);
  const currentNewestSeconds = parseUptimeToSeconds(logs[0]?.time);

  const deviceSessions = sessions
    .filter((session) => session.deviceId === deviceId)
    .sort(
      (a, b) =>
        new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
    );

  const latestDeviceSession = deviceSessions[deviceSessions.length - 1];

  const shouldCreateNewSession =
    !latestDeviceSession ||
    latestDeviceSession.dayKey !== todayKey ||
    currentNewestSeconds < latestDeviceSession.newestLogSeconds;

  if (shouldCreateNewSession) {
    const todaysSessions = deviceSessions.filter(
      (session) => session.dayKey === todayKey,
    );
    const nextSession: StoredHistorySession = {
      id: `${deviceId}-session-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`,
      deviceId,
      dayKey: todayKey,
      sessionNumber: todaysSessions.length + 1,
      recordedAt: nowIso,
      updatedAt: nowIso,
      newestLogSeconds: currentNewestSeconds,
      logs,
    };

    sessions.push(nextSession);
    await saveHistorySessions(sessions);
    return nextSession;
  }

  const updatedSessions = sessions.map((session) =>
    session.id === latestDeviceSession.id
      ? {
          ...session,
          updatedAt: nowIso,
          newestLogSeconds: currentNewestSeconds,
          logs,
        }
      : session,
  );

  await saveHistorySessions(updatedSessions);

  return updatedSessions.find(
    (session) => session.id === latestDeviceSession.id,
  )!;
}

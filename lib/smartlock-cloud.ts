import {
    DataSnapshot,
    DatabaseReference,
    get,
    off,
    onValue,
    ref,
    set,
    update,
} from "firebase/database";

import { db } from "@/lib/firebase";

export type CloudLockState = "locked" | "unlocked" | "unknown";
export type CloudCommandAction = "lock" | "unlock" | "none";

export type CloudDeviceState = {
  online?: boolean;
  wifiConnected?: boolean;
  lockState?: CloudLockState;
  lastSeenAt?: string;
  updatedAt?: string;
};

export type CloudCommand = {
  action: CloudCommandAction;
  requestId: string;
  requestedAt: string;
  source: "app";
};

export type CloudCommandResponse = {
  lastRequestId?: string;
  success?: boolean;
  message?: string;
  updatedAt?: string;
};

function deviceRootRef(cloudId: string): DatabaseReference {
  return ref(db, `devices/${cloudId}`);
}

function stateRef(cloudId: string): DatabaseReference {
  return ref(db, `devices/${cloudId}/state`);
}

function commandRef(cloudId: string): DatabaseReference {
  return ref(db, `devices/${cloudId}/command`);
}

function responseRef(cloudId: string): DatabaseReference {
  return ref(db, `devices/${cloudId}/response`);
}

export async function ensureCloudDevice(
  cloudId: string,
  data?: Record<string, unknown>,
) {
  await update(deviceRootRef(cloudId), {
    cloudId,
    updatedAt: new Date().toISOString(),
    ...(data || {}),
  });
}

export async function getCloudState(
  cloudId: string,
): Promise<CloudDeviceState | null> {
  const snapshot = await get(stateRef(cloudId));
  if (!snapshot.exists()) return null;
  return snapshot.val() as CloudDeviceState;
}

export function subscribeCloudState(
  cloudId: string,
  callback: (state: CloudDeviceState | null) => void,
) {
  const r = stateRef(cloudId);

  const unsubscribe = onValue(r, (snapshot: DataSnapshot) => {
    if (!snapshot.exists()) {
      callback(null);
      return;
    }

    callback(snapshot.val() as CloudDeviceState);
  });

  return () => {
    off(r, "value", unsubscribe);
  };
}

export async function getCloudResponse(
  cloudId: string,
): Promise<CloudCommandResponse | null> {
  const snapshot = await get(responseRef(cloudId));
  if (!snapshot.exists()) return null;
  return snapshot.val() as CloudCommandResponse;
}

export function subscribeCloudResponse(
  cloudId: string,
  callback: (response: CloudCommandResponse | null) => void,
) {
  const r = responseRef(cloudId);

  const unsubscribe = onValue(r, (snapshot: DataSnapshot) => {
    if (!snapshot.exists()) {
      callback(null);
      return;
    }

    callback(snapshot.val() as CloudCommandResponse);
  });

  return () => {
    off(r, "value", unsubscribe);
  };
}

export async function sendCloudCommand(
  cloudId: string,
  action: Exclude<CloudCommandAction, "none">,
) {
  const payload: CloudCommand = {
    action,
    requestId: `req_${Date.now()}`,
    requestedAt: new Date().toISOString(),
    source: "app",
  };

  await set(commandRef(cloudId), payload);
  return payload;
}

export async function cloudLockDevice(cloudId: string) {
  return sendCloudCommand(cloudId, "lock");
}

export async function cloudUnlockDevice(cloudId: string) {
  return sendCloudCommand(cloudId, "unlock");
}

export async function clearCloudCommand(cloudId: string) {
  await set(commandRef(cloudId), {
    action: "none",
    requestId: "",
    requestedAt: "",
    source: "app",
  } satisfies CloudCommand);
}

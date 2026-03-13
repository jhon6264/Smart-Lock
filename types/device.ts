export type ConnectionMode = "ap" | "lan" | "cloud";

export type SmartLockDevice = {
  id: string;
  name: string;
  baseUrl: string;
  deviceId: string;
  deviceKey: string;
  cloudId?: string;
  pinSet: boolean;
  createdAt: string;
  lastSeenAt?: string;
  lastConnectionMode?: ConnectionMode;
  homeSsid?: string;
};

export type PairingDraft = {
  baseUrl: string;
  pairingCode: string;
  deviceName?: string;
  pin?: string;
  deviceId?: string;
  deviceKey?: string;
  pairTtl?: number;
  cloudId?: string;
};

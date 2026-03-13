import {
  loadActiveDeviceId,
  loadDevices,
  saveActiveDeviceId,
  saveDevices,
} from "@/lib/storage";
import { PairingDraft, SmartLockDevice } from "@/types/device";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

type DevicesContextType = {
  devices: SmartLockDevice[];
  activeDeviceId: string | null;
  activeDevice: SmartLockDevice | null;
  draft: PairingDraft;
  setDraft: React.Dispatch<React.SetStateAction<PairingDraft>>;
  addDevice: (device: SmartLockDevice) => Promise<void>;
  setActiveDevice: (id: string | null) => Promise<void>;
  removeDevice: (id: string) => Promise<void>;
  updateDevice: (id: string, patch: Partial<SmartLockDevice>) => Promise<void>;
  resetDraft: () => void;
  loading: boolean;
};

const DevicesContext = createContext<DevicesContextType | null>(null);

const initialDraft: PairingDraft = {
  baseUrl: "http://192.168.4.1",
  pairingCode: "",
};

export function DevicesProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<SmartLockDevice[]>([]);
  const [activeDeviceId, setActiveDeviceIdState] = useState<string | null>(
    null,
  );
  const [draft, setDraft] = useState<PairingDraft>(initialDraft);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        const [savedDevices, savedActiveId] = await Promise.all([
          loadDevices(),
          loadActiveDeviceId(),
        ]);

        if (!mounted) return;

        const safeDevices = Array.isArray(savedDevices) ? savedDevices : [];

        let safeActiveId: string | null = savedActiveId;
        if (
          safeActiveId &&
          !safeDevices.some((device) => device.id === safeActiveId)
        ) {
          safeActiveId = safeDevices[0]?.id ?? null;
          await saveActiveDeviceId(safeActiveId);
        }

        setDevices(safeDevices);
        setActiveDeviceIdState(safeActiveId);
      } catch (error) {
        console.log("DevicesProvider init error:", error);

        if (!mounted) return;

        setDevices([]);
        setActiveDeviceIdState(null);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    init();

    return () => {
      mounted = false;
    };
  }, []);

  const persistDevices = async (next: SmartLockDevice[]) => {
    setDevices(next);
    await saveDevices(next);
  };

  const setActiveDevice = async (id: string | null) => {
    setActiveDeviceIdState(id);
    await saveActiveDeviceId(id);
  };

  const addDevice = async (device: SmartLockDevice) => {
    const next = [...devices, device];
    await persistDevices(next);
    await setActiveDevice(device.id);
  };

  const removeDevice = async (id: string) => {
    const next = devices.filter((d) => d.id !== id);
    await persistDevices(next);

    if (activeDeviceId === id) {
      const fallback = next[0]?.id ?? null;
      await setActiveDevice(fallback);
    }
  };

  const updateDevice = async (id: string, patch: Partial<SmartLockDevice>) => {
    const next = devices.map((d) => (d.id === id ? { ...d, ...patch } : d));
    await persistDevices(next);
  };

  const resetDraft = () => setDraft(initialDraft);

  const activeDevice = useMemo(
    () => devices.find((d) => d.id === activeDeviceId) ?? null,
    [devices, activeDeviceId],
  );

  const value = useMemo(
    () => ({
      devices,
      activeDeviceId,
      activeDevice,
      draft,
      setDraft,
      addDevice,
      setActiveDevice,
      removeDevice,
      updateDevice,
      resetDraft,
      loading,
    }),
    [devices, activeDeviceId, activeDevice, draft, loading],
  );

  return (
    <DevicesContext.Provider value={value}>{children}</DevicesContext.Provider>
  );
}

export function useDevices() {
  const ctx = useContext(DevicesContext);
  if (!ctx) throw new Error("useDevices must be used inside DevicesProvider");
  return ctx;
}

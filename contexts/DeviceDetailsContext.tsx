import { useLocalSearchParams } from "expo-router";
import React, { createContext, useContext, useMemo } from "react";

import { useDevices } from "@/contexts/DevicesContext";
import { SmartLockDevice } from "@/types/device";

type DeviceDetailsContextType = {
  deviceIdParam: string | undefined;
  device: SmartLockDevice | null;
};

const DeviceDetailsContext = createContext<DeviceDetailsContextType | null>(
  null,
);

export function DeviceDetailsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { devices } = useDevices();

  const device = useMemo(() => {
    if (!id) return null;
    return devices.find((d) => d.id === id) ?? null;
  }, [devices, id]);

  const value = useMemo(
    () => ({
      deviceIdParam: id,
      device,
    }),
    [id, device],
  );

  return (
    <DeviceDetailsContext.Provider value={value}>
      {children}
    </DeviceDetailsContext.Provider>
  );
}

export function useDeviceDetails() {
  const ctx = useContext(DeviceDetailsContext);
  if (!ctx) {
    throw new Error(
      "useDeviceDetails must be used inside DeviceDetailsProvider",
    );
  }
  return ctx;
}

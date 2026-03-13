import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDeviceDetails } from "@/contexts/DeviceDetailsContext";
import { useDevices } from "@/contexts/DevicesContext";
import {
  apBaseUrl,
  DeviceStatusResponse,
  getStatus,
  lanBaseUrl,
  lockDevice,
  unlockDevice,
} from "@/lib/smartlock-api";
import {
  cloudLockDevice,
  cloudUnlockDevice,
  getCloudState,
} from "@/lib/smartlock-cloud";
import { recordAppHistoryAction } from "@/lib/storage";
import { COLORS } from "@/lib/theme";

type AppModalState = {
  visible: boolean;
  title: string;
  message: string;
};

function ControlSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={[styles.skeletonCard, { height: 118 }]} />
      <View style={[styles.skeletonCard, { height: 132 }]} />
      <View style={[styles.skeletonCard, { height: 138 }]} />
    </View>
  );
}

const AUTO_REFRESH_MS = 4000;
const ACTION_ANIMATION_MS = 1300;

export default function DeviceControlScreen() {
  const { device } = useDeviceDetails();
  const { updateDevice } = useDevices();

  const [status, setStatus] = useState<DeviceStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<"lock" | "unlock" | null>(null);
  const [optimisticLocked, setOptimisticLocked] = useState<boolean | null>(
    null,
  );
  const [modalState, setModalState] = useState<AppModalState>({
    visible: false,
    title: "",
    message: "",
  });

  const actionAnim = useRef(new Animated.Value(0)).current;
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statusRef = useRef<DeviceStatusResponse | null>(null);
  const deviceRef = useRef(device);
  const optimisticLockedRef = useRef<boolean | null>(null);

  useEffect(() => {
    deviceRef.current = device;
  }, [device]);

  useEffect(() => {
    optimisticLockedRef.current = optimisticLocked;
  }, [optimisticLocked]);

  const showModal = useCallback((title: string, message: string) => {
    setModalState({
      visible: true,
      title,
      message,
    });
  }, []);

  const hideModal = useCallback(() => {
    setModalState((prev) => ({ ...prev, visible: false }));
  }, []);

  const animateActionCard = useCallback(
    (locked: boolean, immediate = false) => {
      if (immediate) {
        actionAnim.stopAnimation();
        actionAnim.setValue(locked ? 1 : 0);
        return;
      }

      Animated.timing(actionAnim, {
        toValue: locked ? 1 : 0,
        duration: ACTION_ANIMATION_MS,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: false,
      }).start();
    },
    [actionAnim],
  );

  const resolveStatus = useCallback(async () => {
    const currentDevice = deviceRef.current;
    if (!currentDevice) {
      return null;
    }

    const candidates = [
      currentDevice.baseUrl?.trim(),
      statusRef.current?.sta_ip ? lanBaseUrl(statusRef.current.sta_ip) : "",
      apBaseUrl(),
    ].filter(Boolean) as string[];

    const uniqueCandidates = [...new Set(candidates)];
    let lastError: any = null;

    for (const baseUrl of uniqueCandidates) {
      try {
        const data = await getStatus(baseUrl, currentDevice.deviceKey);

        const nextBaseUrl =
          data.connected && data.sta_ip?.trim()
            ? lanBaseUrl(data.sta_ip)
            : apBaseUrl();

        await updateDevice(currentDevice.id, {
          baseUrl: nextBaseUrl,
          lastSeenAt: new Date().toISOString(),
          lastConnectionMode: nextBaseUrl.includes("192.168.4.1")
            ? "ap"
            : "lan",
        });

        return {
          data,
          baseUrl: nextBaseUrl,
        };
      } catch (error: any) {
        lastError = error;
      }
    }

    if (currentDevice.cloudId) {
      try {
        const cloudState = await getCloudState(currentDevice.cloudId);

        if (cloudState) {
          await updateDevice(currentDevice.id, {
            lastSeenAt: new Date().toISOString(),
            lastConnectionMode: "cloud",
          });

          return {
            data: {
              locked: cloudState.lockState === "locked",
              night: false,
              autolock: 0,
              autolockEnabled: false,
              obstacleLockEnabled: false,
              temp: -1,
              hum: -1,
              connected: !!cloudState.wifiConnected,
              sta_ip: "",
              rssi: 0,
              pinSet: currentDevice.pinSet,
            },
            baseUrl: currentDevice.baseUrl,
          };
        }
      } catch (cloudError: any) {
        lastError = cloudError ?? lastError;
      }
    }

    throw lastError || new Error("Failed to load device status.");
  }, [updateDevice]);

  const loadStatus = useCallback(
    async (options?: { silent?: boolean; isRefresh?: boolean }) => {
      const currentDevice = deviceRef.current;
      if (!currentDevice) return;

      const silent = options?.silent ?? false;
      const isRefresh = options?.isRefresh ?? false;

      if (!silent && !isRefresh) {
        setLoading(true);
      }

      if (isRefresh) {
        setRefreshing(true);
      }

      try {
        const result = await resolveStatus();

        if (result) {
          statusRef.current = result.data;
          setStatus(result.data);

          const optimisticValue = optimisticLockedRef.current;
          if (
            optimisticValue !== null &&
            result.data.locked === optimisticValue
          ) {
            setOptimisticLocked(null);
          }
        }
      } catch (error: any) {
        if (!silent) {
          showModal(
            "Status Error",
            error?.message || "Failed to load device status.",
          );
        }
      } finally {
        if (!silent && !isRefresh) {
          setLoading(false);
        }
        if (isRefresh) {
          setRefreshing(false);
        }
      }
    },
    [resolveStatus, showModal],
  );

  useEffect(() => {
    if (!device?.id) return;
    setOptimisticLocked(null);
    loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device?.id]);

  useEffect(() => {
    if (!device?.id) return;

    pollingRef.current = setInterval(() => {
      if (busyAction === null) {
        loadStatus({ silent: true });
      }
    }, AUTO_REFRESH_MS);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [device?.id, busyAction, loadStatus]);

  useEffect(() => {
    if (status) {
      statusRef.current = status;
    }
  }, [status]);

  const actualLocked = !!status?.locked;
  const isLocked = optimisticLocked ?? actualLocked;
  const isSyncingState =
    optimisticLocked !== null && optimisticLocked !== actualLocked;

  useEffect(() => {
    animateActionCard(isLocked, loading && !status ? true : false);
  }, [animateActionCard, isLocked, loading, status]);

  const effectiveBaseUrl = useMemo(() => {
    if (!device) return "";
    if (status?.connected && status?.sta_ip) {
      return lanBaseUrl(status.sta_ip);
    }
    return device.baseUrl || apBaseUrl();
  }, [device, status]);

  const syncStatusInBackground = useCallback(() => {
    loadStatus({ silent: true }).catch(() => {});
  }, [loadStatus]);

  const handleUnlock = async () => {
    if (!device || busyAction !== null || !isLocked) return;

    const previousOptimistic = optimisticLockedRef.current;
    const previousActualLocked = statusRef.current?.locked ?? true;

    try {
      setBusyAction("unlock");
      animateActionCard(false);

      try {
        await unlockDevice(effectiveBaseUrl, device.deviceKey);

        await updateDevice(device.id, {
          lastSeenAt: new Date().toISOString(),
          lastConnectionMode: effectiveBaseUrl.includes("192.168.4.1")
            ? "ap"
            : "lan",
        });
      } catch (localError: any) {
        if (device.cloudId) {
          await cloudUnlockDevice(device.cloudId);

          await updateDevice(device.id, {
            lastSeenAt: new Date().toISOString(),
            lastConnectionMode: "cloud",
          });
        } else {
          throw localError;
        }
      }

      setOptimisticLocked(false);
      setBusyAction(null);

      await recordAppHistoryAction(device.id, {
        type: "unlock",
        title: "Unlocked",
        color: "green",
      });

      syncStatusInBackground();
    } catch (error: any) {
      setBusyAction(null);
      setOptimisticLocked(previousOptimistic);
      animateActionCard(previousOptimistic ?? previousActualLocked, true);

      showModal("Unlock Error", error?.message || "Failed to unlock device.");
    }
  };

  const handleLock = async () => {
    if (!device || busyAction !== null || isLocked) return;

    const previousOptimistic = optimisticLockedRef.current;
    const previousActualLocked = statusRef.current?.locked ?? false;

    try {
      setBusyAction("lock");
      animateActionCard(true);

      try {
        await lockDevice(effectiveBaseUrl, device.deviceKey);

        await updateDevice(device.id, {
          lastSeenAt: new Date().toISOString(),
          lastConnectionMode: effectiveBaseUrl.includes("192.168.4.1")
            ? "ap"
            : "lan",
        });
      } catch (localError: any) {
        if (device.cloudId) {
          await cloudLockDevice(device.cloudId);

          await updateDevice(device.id, {
            lastSeenAt: new Date().toISOString(),
            lastConnectionMode: "cloud",
          });
        } else {
          throw localError;
        }
      }

      setOptimisticLocked(true);
      setBusyAction(null);

      await recordAppHistoryAction(device.id, {
        type: "lock",
        title: "Locked",
        color: "red",
      });

      syncStatusInBackground();
    } catch (error: any) {
      setBusyAction(null);
      setOptimisticLocked(previousOptimistic);
      animateActionCard(previousOptimistic ?? previousActualLocked, true);

      showModal("Lock Error", error?.message || "Failed to lock device.");
    }
  };

  const actionBorderColor = actionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [COLORS.ok, COLORS.danger],
  });

  const actionBackgroundColor = actionAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(81, 207, 102, 0.10)", "rgba(255, 107, 107, 0.10)"],
  });

  if (!device) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText>Device not found.</ThemedText>
      </ThemedView>
    );
  }

  if (loading && !status) {
    return (
      <ThemedView style={styles.container}>
        <ControlSkeleton />
      </ThemedView>
    );
  }

  const wifiConnected = !!status?.connected;
  const hasTemp = typeof status?.temp === "number" && status.temp >= 0;
  const hasHum = typeof status?.hum === "number" && status.hum >= 0;

  const wifiStatusColor = wifiConnected ? COLORS.ok : COLORS.danger;
  const lockStateColor = isLocked ? COLORS.danger : COLORS.ok;
  const tempColor = hasTemp
    ? (status?.temp ?? 0) < 30
      ? COLORS.temp
      : COLORS.danger
    : COLORS.danger;
  const humColor = hasHum ? COLORS.ok : COLORS.muted;

  const unlockIsActive = !isLocked;
  const lockIsActive = isLocked;

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadStatus({ isRefresh: true })}
          />
        }
      >
        <View style={styles.card}>
          <ThemedText style={styles.deviceName}>{device.name}</ThemedText>

          <View style={styles.summaryRow}>
            <ThemedText style={styles.summaryLabel}>Status:</ThemedText>
            <ThemedText
              style={[styles.summaryValue, { color: wifiStatusColor }]}
            >
              {wifiConnected ? "Wi-Fi Connected" : "Wi-Fi Not Connected"}
            </ThemedText>
          </View>

          <View style={styles.summaryRow}>
            <ThemedText style={styles.summaryLabel}>Lock State:</ThemedText>
            <ThemedText
              style={[styles.summaryValue, { color: lockStateColor }]}
            >
              {isLocked ? "Locked" : "Unlocked"}
            </ThemedText>
          </View>

          <View style={styles.summaryRow}>
            <ThemedText style={styles.summaryLabel}>Route:</ThemedText>
            <ThemedText style={styles.summaryValue}>
              {device.lastConnectionMode?.toUpperCase() || "UNKNOWN"}
            </ThemedText>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.sensorRow}>
            <View style={styles.sensorItem}>
              <MaterialCommunityIcons
                name="thermometer"
                size={24}
                color={tempColor}
              />
              <ThemedText style={styles.sensorLabel}>Temperature</ThemedText>
              <ThemedText style={[styles.sensorValue, { color: tempColor }]}>
                {hasTemp ? `${status?.temp}°C` : "--"}
              </ThemedText>
            </View>

            <View style={styles.sensorDivider} />

            <View style={styles.sensorItem}>
              <MaterialCommunityIcons
                name="water-percent"
                size={24}
                color={COLORS.ok}
              />
              <ThemedText style={styles.sensorLabel}>Humidity</ThemedText>
              <ThemedText style={[styles.sensorValue, { color: humColor }]}>
                {hasHum ? `${status?.hum}%` : "--"}
              </ThemedText>
            </View>
          </View>
        </View>

        <Animated.View
          style={[
            styles.card,
            styles.actionCard,
            {
              borderColor: actionBorderColor,
              backgroundColor: actionBackgroundColor,
            },
          ]}
        >
          <View style={styles.actionCardHeader}>
            <ThemedText style={styles.actionCardTitle}>Controls</ThemedText>

            <ThemedText
              style={[
                styles.actionStateText,
                { color: isLocked ? COLORS.danger : COLORS.ok },
              ]}
            >
              {busyAction ? "Changing..." : isLocked ? "Locked" : "Unlocked"}
            </ThemedText>
          </View>

          <View style={styles.actionRow}>
            <Pressable
              style={[
                styles.actionButton,
                unlockIsActive
                  ? styles.unlockButtonActive
                  : styles.unlockButtonInactive,
                busyAction !== null && styles.disabled,
              ]}
              disabled={busyAction !== null}
              onPress={handleUnlock}
            >
              {busyAction === "unlock" ? (
                <ActivityIndicator
                  color={unlockIsActive ? COLORS.primaryText : COLORS.text}
                />
              ) : (
                <ThemedText
                  style={
                    unlockIsActive
                      ? styles.unlockButtonTextActive
                      : styles.unlockButtonTextInactive
                  }
                >
                  Unlock
                </ThemedText>
              )}
            </Pressable>

            <Pressable
              style={[
                styles.actionButton,
                lockIsActive
                  ? styles.lockButtonActive
                  : styles.lockButtonInactive,
                busyAction !== null && styles.disabled,
              ]}
              disabled={busyAction !== null}
              onPress={handleLock}
            >
              {busyAction === "lock" ? (
                <ActivityIndicator
                  color={lockIsActive ? COLORS.primaryText : COLORS.text}
                />
              ) : (
                <ThemedText
                  style={
                    lockIsActive
                      ? styles.lockButtonTextActive
                      : styles.lockButtonTextInactive
                  }
                >
                  Lock
                </ThemedText>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </ScrollView>

      <Modal
        transparent
        visible={modalState.visible}
        animationType="fade"
        onRequestClose={hideModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ThemedText style={styles.modalTitle}>
              {modalState.title}
            </ThemedText>
            <ThemedText style={styles.modalMessage}>
              {modalState.message}
            </ThemedText>

            <Pressable style={styles.modalButton} onPress={hideModal}>
              <ThemedText style={styles.modalButtonText}>Okay</ThemedText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    gap: 14,
    padding: 16,
    paddingBottom: 28,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.bg,
  },

  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },

  deviceName: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: 4,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryLabel: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: "800",
    textAlign: "right",
    flexShrink: 1,
  },

  sensorRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  sensorItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 4,
  },
  sensorDivider: {
    width: 1,
    backgroundColor: COLORS.border,
    marginHorizontal: 8,
  },
  sensorLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  sensorValue: {
    fontSize: 24,
    fontWeight: "800",
  },

  actionCard: {
    gap: 14,
  },
  actionCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  actionTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  actionCardTitle: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: "800",
  },
  syncBadge: {
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  syncBadgeText: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "700",
  },
  actionStateText: {
    fontSize: 14,
    fontWeight: "800",
  },
  actionRow: {
    flexDirection: "row",
    gap: 12,
  },
  actionButton: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },

  unlockButtonActive: {
    backgroundColor: COLORS.ok,
    borderColor: COLORS.ok,
  },
  unlockButtonInactive: {
    backgroundColor: COLORS.inputBg,
    borderColor: COLORS.border,
  },
  lockButtonActive: {
    backgroundColor: COLORS.danger,
    borderColor: COLORS.danger,
  },
  lockButtonInactive: {
    backgroundColor: COLORS.inputBg,
    borderColor: COLORS.border,
  },

  unlockButtonTextActive: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 15,
  },
  unlockButtonTextInactive: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 15,
  },
  lockButtonTextActive: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 15,
  },
  lockButtonTextInactive: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 15,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: COLORS.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
    gap: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.text,
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.muted,
  },
  modalButton: {
    marginTop: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  modalButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 15,
  },

  skeletonWrap: {
    padding: 16,
    gap: 14,
  },
  skeletonCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 18,
    opacity: 0.8,
  },

  disabled: {
    opacity: 0.7,
  },
});

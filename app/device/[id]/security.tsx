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
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDeviceDetails } from "@/contexts/DeviceDetailsContext";
import { useDevices } from "@/contexts/DevicesContext";
import {
  apBaseUrl,
  changePin,
  DeviceStatusResponse,
  getStatus,
  lanBaseUrl,
  setAutolockEnabled,
} from "@/lib/smartlock-api";
import { recordAppHistoryAction } from "@/lib/storage";
import { COLORS } from "@/lib/theme";

type AppModalState = {
  visible: boolean;
  title: string;
  message: string;
};

function SecuritySkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={[styles.skeletonCard, { height: 150 }]} />
      <View style={[styles.skeletonCard, { height: 156 }]} />
    </View>
  );
}

const AUTO_REFRESH_MS = 4000;

export default function DeviceSecurityScreen() {
  const { device } = useDeviceDetails();
  const { updateDevice } = useDevices();

  const [status, setStatus] = useState<DeviceStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingToggle, setSavingToggle] = useState<"autolock" | null>(null);
  const [pinStep, setPinStep] = useState<"idle" | "current" | "new">("idle");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [modalState, setModalState] = useState<AppModalState>({
    visible: false,
    title: "",
    message: "",
  });

  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const statusRef = useRef<DeviceStatusResponse | null>(null);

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

  const resetPinFlow = useCallback(() => {
    setPinStep("idle");
    setCurrentPin("");
    setNewPin("");
    setShowCurrentPin(false);
    setShowNewPin(false);
  }, []);

  const resolveStatus = useCallback(async () => {
    if (!device) {
      return null;
    }

    const candidates = [
      device.baseUrl?.trim(),
      statusRef.current?.sta_ip ? lanBaseUrl(statusRef.current.sta_ip) : "",
      apBaseUrl(),
    ].filter(Boolean) as string[];

    const uniqueCandidates = [...new Set(candidates)];
    let lastError: any = null;

    for (const baseUrl of uniqueCandidates) {
      try {
        const data = await getStatus(baseUrl, device.deviceKey);

        const nextBaseUrl =
          data.connected && data.sta_ip?.trim()
            ? lanBaseUrl(data.sta_ip)
            : apBaseUrl();

        if (nextBaseUrl !== device.baseUrl) {
          await updateDevice(device.id, {
            baseUrl: nextBaseUrl,
            lastSeenAt: new Date().toISOString(),
          });
        } else {
          await updateDevice(device.id, {
            lastSeenAt: new Date().toISOString(),
          });
        }

        return {
          data,
          baseUrl: nextBaseUrl,
        };
      } catch (error: any) {
        lastError = error;
      }
    }

    throw lastError || new Error("Failed to load security status.");
  }, [device, updateDevice]);

  const loadStatus = useCallback(
    async (options?: { silent?: boolean; isRefresh?: boolean }) => {
      if (!device) return;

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
          setStatus(result.data);
          statusRef.current = result.data;
        }
      } catch (error: any) {
        if (!silent) {
          showModal(
            "Status Error",
            error?.message || "Failed to load security status.",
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
    [device, resolveStatus, showModal],
  );

  useEffect(() => {
    if (!device) return;
    loadStatus();
  }, [device?.id, loadStatus]);

  useEffect(() => {
    if (!device) return;

    pollingRef.current = setInterval(() => {
      if (savingToggle === null && !savingPin) {
        loadStatus({ silent: true });
      }
    }, AUTO_REFRESH_MS);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [device?.id, loadStatus, savingPin, savingToggle]);

  useEffect(() => {
    if (status) {
      statusRef.current = status;
    }
  }, [status]);

  const effectiveBaseUrl = useMemo(() => {
    if (!device) return "";
    if (status?.connected && status?.sta_ip) {
      return lanBaseUrl(status.sta_ip);
    }
    return device.baseUrl || apBaseUrl();
  }, [device, status]);

  const handleToggleAutolock = async (value: boolean) => {
    if (!device) return;

    try {
      setSavingToggle("autolock");
      await setAutolockEnabled(effectiveBaseUrl, device.deviceKey, value);
      await loadStatus({ silent: true });
    } catch (error: any) {
      showModal(
        "Auto-lock Error",
        error?.message || "Failed to update auto-lock.",
      );
    } finally {
      setSavingToggle(null);
    }
  };

  const handleStartChangePin = () => {
    setPinStep("current");
    setCurrentPin("");
    setNewPin("");
    setShowCurrentPin(false);
    setShowNewPin(false);
  };

  const handleVerifyCurrentPin = () => {
    if (currentPin.length !== 4) {
      showModal("Invalid PIN", "Please enter your current 4-digit PIN.");
      return;
    }

    setPinStep("new");
    setNewPin("");
    setShowNewPin(false);
  };

  const handleSaveNewPin = async () => {
    if (!device) return;

    if (currentPin.length !== 4) {
      showModal("Invalid PIN", "Please enter your current 4-digit PIN.");
      return;
    }

    if (newPin.length !== 4) {
      showModal("Invalid PIN", "Please enter a new 4-digit PIN.");
      return;
    }

    if (newPin === currentPin) {
      showModal(
        "Invalid PIN",
        "New PIN must be different from the current PIN.",
      );
      return;
    }

    try {
      setSavingPin(true);
      await changePin(effectiveBaseUrl, device.deviceKey, currentPin, newPin);
      await recordAppHistoryAction(device.id, {
        type: "pin-change",
        title: "Change PIN",
        color: "red",
      });
      await loadStatus({ silent: true });
      resetPinFlow();
      showModal("PIN Updated", "Your lock PIN has been changed successfully.");
    } catch (error: any) {
      showModal("PIN Error", error?.message || "Failed to change PIN.");
    } finally {
      setSavingPin(false);
    }
  };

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
        <SecuritySkeleton />
      </ThemedView>
    );
  }

  const wifiConnected = !!status?.connected;
  const wifiStatusColor = wifiConnected ? COLORS.ok : COLORS.danger;
  const pinPreview = status?.pinPreview || (status?.pinSet ? "****" : "----");

  return (
    <ThemedView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadStatus({ isRefresh: true })}
          />
        }
      >
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderTextWrap}>
              <ThemedText style={styles.cardLabel}>
                PIN Configuration
              </ThemedText>
              <ThemedText style={styles.cardValue}>
                PIN: {pinPreview}
              </ThemedText>
              <ThemedText style={styles.helper}>
                Change the lock PIN securely by entering the current PIN first.
              </ThemedText>
            </View>

            <View
              style={[styles.statusBadge, { borderColor: wifiStatusColor }]}
            >
              <View
                style={[styles.statusDot, { backgroundColor: wifiStatusColor }]}
              />
              <ThemedText style={styles.statusBadgeText}>
                {wifiConnected ? "Connected" : "Offline"}
              </ThemedText>
            </View>
          </View>

          {pinStep === "idle" ? (
            <Pressable
              style={styles.primaryButton}
              onPress={handleStartChangePin}
            >
              <ThemedText style={styles.primaryButtonText}>
                Change PIN
              </ThemedText>
            </Pressable>
          ) : null}

          {pinStep === "current" ? (
            <View style={styles.flowWrap}>
              <View style={styles.flowHeader}>
                <MaterialCommunityIcons
                  name="lock-check-outline"
                  size={20}
                  color={COLORS.text}
                />
                <ThemedText style={styles.flowTitle}>
                  Verify Current PIN
                </ThemedText>
              </View>

              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={currentPin}
                  onChangeText={(text) =>
                    setCurrentPin(text.replace(/[^0-9]/g, "").slice(0, 4))
                  }
                  keyboardType="number-pad"
                  placeholder="Enter current PIN"
                  placeholderTextColor={COLORS.muted}
                  secureTextEntry={!showCurrentPin}
                  maxLength={4}
                />

                <Pressable
                  style={styles.eyeButton}
                  onPress={() => setShowCurrentPin((prev) => !prev)}
                >
                  <MaterialCommunityIcons
                    name={showCurrentPin ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={COLORS.muted}
                  />
                </Pressable>
              </View>

              <View style={styles.actionRow}>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={resetPinFlow}
                >
                  <ThemedText style={styles.secondaryButtonText}>
                    Cancel
                  </ThemedText>
                </Pressable>

                <Pressable
                  style={styles.primaryHalfButton}
                  onPress={handleVerifyCurrentPin}
                >
                  <ThemedText style={styles.primaryButtonText}>Next</ThemedText>
                </Pressable>
              </View>
            </View>
          ) : null}

          {pinStep === "new" ? (
            <View style={styles.flowWrap}>
              <View style={styles.flowHeader}>
                <MaterialCommunityIcons
                  name="form-textbox-password"
                  size={20}
                  color={COLORS.text}
                />
                <ThemedText style={styles.flowTitle}>Set New PIN</ThemedText>
              </View>

              <View style={styles.inputWrap}>
                <TextInput
                  style={styles.input}
                  value={newPin}
                  onChangeText={(text) =>
                    setNewPin(text.replace(/[^0-9]/g, "").slice(0, 4))
                  }
                  keyboardType="number-pad"
                  placeholder="Enter new PIN"
                  placeholderTextColor={COLORS.muted}
                  secureTextEntry={!showNewPin}
                  maxLength={4}
                />

                <Pressable
                  style={styles.eyeButton}
                  onPress={() => setShowNewPin((prev) => !prev)}
                >
                  <MaterialCommunityIcons
                    name={showNewPin ? "eye-off-outline" : "eye-outline"}
                    size={20}
                    color={COLORS.muted}
                  />
                </Pressable>
              </View>

              <View style={styles.actionRow}>
                <Pressable
                  style={styles.secondaryButton}
                  onPress={resetPinFlow}
                >
                  <ThemedText style={styles.secondaryButtonText}>
                    Cancel
                  </ThemedText>
                </Pressable>

                <Pressable
                  style={[
                    styles.primaryHalfButton,
                    savingPin && styles.disabled,
                  ]}
                  onPress={handleSaveNewPin}
                  disabled={savingPin}
                >
                  {savingPin ? (
                    <ActivityIndicator color={COLORS.primaryText} />
                  ) : (
                    <ThemedText style={styles.primaryButtonText}>
                      Save PIN
                    </ThemedText>
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderTextWrap}>
              <ThemedText style={styles.cardLabel}>Auto-lock</ThemedText>
              <ThemedText style={styles.cardValue}>
                {status?.autolockEnabled ? "Enabled" : "Disabled"}
              </ThemedText>
              <ThemedText style={styles.helper}>
                Auto-lock delay is controlled by the device knob and reflected
                here.
              </ThemedText>
            </View>

            {savingToggle === "autolock" ? (
              <ActivityIndicator color={COLORS.text} />
            ) : (
              <Switch
                value={!!status?.autolockEnabled}
                onValueChange={handleToggleAutolock}
                disabled={savingToggle !== null || savingPin}
              />
            )}
          </View>

          <View style={styles.divider} />

          <View style={styles.delayCard}>
            <View style={styles.delayLeft}>
              <MaterialCommunityIcons
                name="timer-outline"
                size={22}
                color={COLORS.ok}
              />
              <View style={styles.delayTextWrap}>
                <ThemedText style={styles.delayLabel}>Current Delay</ThemedText>
                <ThemedText style={styles.delayValue}>
                  {status?.autolock ?? "--"} seconds
                </ThemedText>
              </View>
            </View>

            <View style={styles.delayBadge}>
              <ThemedText style={styles.delayBadgeText}>Hardware</ThemedText>
            </View>
          </View>
        </View>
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
    gap: 16,
    padding: 16,
    paddingBottom: 32,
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
    gap: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  cardHeaderTextWrap: {
    flex: 1,
  },
  cardLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  cardValue: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "800",
    marginTop: 4,
  },
  helper: {
    color: COLORS.muted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },

  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.inputBg,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  statusBadgeText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },

  flowWrap: {
    gap: 12,
  },
  flowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flowTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },
  inputWrap: {
    position: "relative",
    justifyContent: "center",
  },
  input: {
    backgroundColor: COLORS.inputBg,
    color: COLORS.text,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingLeft: 14,
    paddingRight: 46,
    paddingVertical: 14,
    fontSize: 16,
  },
  eyeButton: {
    position: "absolute",
    right: 14,
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },

  actionRow: {
    flexDirection: "row",
    gap: 12,
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryHalfButton: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 15,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: COLORS.inputBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 15,
  },

  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  delayCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.inputBg,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  delayLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  delayTextWrap: {
    flex: 1,
  },
  delayLabel: {
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  delayValue: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginTop: 4,
  },
  delayBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.ok,
    backgroundColor: "rgba(81, 207, 102, 0.10)",
  },
  delayBadgeText: {
    color: COLORS.ok,
    fontSize: 12,
    fontWeight: "800",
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
    gap: 16,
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

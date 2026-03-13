import { Ionicons } from "@expo/vector-icons";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  AppStateStatus,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDeviceDetails } from "@/contexts/DeviceDetailsContext";
import { useDevices } from "@/contexts/DevicesContext";
import {
  WifiScanItem,
  apBaseUrl,
  clearWifi,
  getNextBaseUrlFromStatus,
  getStatus,
  getWifiStatus,
  lanBaseUrl,
  saveWifi,
  scanWifi,
} from "@/lib/smartlock-api";
import { COLORS } from "@/lib/theme";

type HandoffMode = "home" | "smartlock" | null;
type HandoffStep = "open-settings" | "confirm-switch";

function WifiSkeleton() {
  return (
    <View style={styles.skeletonWrap}>
      <View style={[styles.skeletonCard, { height: 150 }]} />
      <View style={[styles.skeletonCard, { height: 150 }]} />
      <View style={[styles.skeletonCard, { height: 340 }]} />
    </View>
  );
}

function extractHostFromUrl(url?: string) {
  if (!url) return "-";
  try {
    return url.replace(/^https?:\/\//, "").split("/")[0] || "-";
  } catch {
    return "-";
  }
}

function parseConnectedSsid(statusText: string) {
  if (!statusText) return "";

  const upper = statusText.toUpperCase();
  const idx = upper.indexOf("CONNECTED TO ");
  if (idx >= 0) {
    const after = statusText.substring(idx + "CONNECTED TO ".length);
    const ipIdx = after.toUpperCase().indexOf(" IP ");
    const rssiIdx = after.toUpperCase().indexOf(" RSSI ");
    let end = after.length;

    if (ipIdx >= 0) end = Math.min(end, ipIdx);
    if (rssiIdx >= 0) end = Math.min(end, rssiIdx);

    return after.substring(0, end).trim();
  }

  return "";
}

async function openWifiSettingsExternal() {
  if (Platform.OS === "android") {
    const androidLinking = Linking as Linking & {
      sendIntent?: (action: string) => Promise<void>;
    };

    if (androidLinking.sendIntent) {
      await androidLinking.sendIntent("android.settings.WIFI_SETTINGS");
      return;
    }
  }

  await Linking.openSettings();
}

export default function DeviceWifiScreen() {
  const { device } = useDeviceDetails();
  const { updateDevice } = useDevices();

  const [wifiStatus, setWifiStatus] = useState("");
  const [statusData, setStatusData] = useState<any>(null);
  const [networks, setNetworks] = useState<WifiScanItem[]>([]);
  const [selectedSsid, setSelectedSsid] = useState("");
  const [pass, setPass] = useState("");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [scanLoading, setScanLoading] = useState(false);
  const [connectLoading, setConnectLoading] = useState(false);
  const [disconnectLoading, setDisconnectLoading] = useState(false);

  const [showPassword, setShowPassword] = useState(false);

  const [handoffVisible, setHandoffVisible] = useState(false);
  const [handoffMode, setHandoffMode] = useState<HandoffMode>(null);
  const [handoffStep, setHandoffStep] = useState<HandoffStep>("open-settings");
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffMessage, setHandoffMessage] = useState("");
  const [handoffError, setHandoffError] = useState("");
  const [settingsCountdown, setSettingsCountdown] = useState(4);

  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const homeTargetBaseUrlRef = useRef<string>("");

  const isAnyBusy =
    scanLoading ||
    connectLoading ||
    disconnectLoading ||
    handoffBusy ||
    handoffVisible;

  const isCountingDown =
    handoffVisible && handoffStep === "open-settings" && settingsCountdown >= 0;

  const showNonBlockingError = useCallback(
    (title: string, message: string) => {
      if (handoffVisible) {
        setHandoffError(message || title);
        return;
      }

      Alert.alert(title, message);
    },
    [handoffVisible],
  );

  const saveResolvedBaseUrl = useCallback(
    async (nextBaseUrl: string) => {
      if (!device) return nextBaseUrl;

      if (nextBaseUrl !== device.baseUrl) {
        await updateDevice(device.id, {
          baseUrl: nextBaseUrl,
          lastSeenAt: new Date().toISOString(),
        });
      }

      return nextBaseUrl;
    },
    [device, updateDevice],
  );

  const loadWifi = useCallback(
    async (options?: { silent?: boolean; preferredBaseUrl?: string }) => {
      if (!device) return false;

      const silent = !!options?.silent;

      const candidates = Array.from(
        new Set(
          [
            options?.preferredBaseUrl,
            homeTargetBaseUrlRef.current || undefined,
            device.baseUrl,
            apBaseUrl(),
          ].filter(Boolean) as string[],
        ),
      );

      let lastError: any = null;

      for (const candidate of candidates) {
        try {
          const status = await getStatus(candidate, device.deviceKey);
          setStatusData(status);

          const nextBaseUrl = getNextBaseUrlFromStatus(candidate, status);
          await saveResolvedBaseUrl(nextBaseUrl);

          if (status?.connected && status?.sta_ip) {
            homeTargetBaseUrlRef.current = lanBaseUrl(status.sta_ip);
          }

          try {
            const wifiText = await getWifiStatus(candidate, device.deviceKey);
            setWifiStatus(wifiText);
          } catch {
            setWifiStatus("");
          }

          setLoading(false);
          setRefreshing(false);
          return true;
        } catch (error: any) {
          lastError = error;
        }
      }

      setLoading(false);
      setRefreshing(false);

      if (!silent) {
        showNonBlockingError(
          "WiFi Error",
          lastError?.message || "Failed to load WiFi status.",
        );
      }

      return false;
    },
    [device, saveResolvedBaseUrl, showNonBlockingError],
  );

  useEffect(() => {
    loadWifi();
  }, [loadWifi]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      if (
        handoffVisible &&
        handoffStep === "open-settings" &&
        prev.match(/inactive|background/) &&
        nextState === "active"
      ) {
        setHandoffStep("confirm-switch");
      }
    });

    return () => sub.remove();
  }, [handoffVisible, handoffStep]);

  useEffect(() => {
    if (!handoffVisible || handoffStep !== "open-settings") return;

    setSettingsCountdown(4);

    const interval = setInterval(() => {
      setSettingsCountdown((prev) => {
        if (prev <= 0) {
          clearInterval(interval);
          return -1;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [handoffVisible, handoffStep]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadWifi({ silent: false });
  };

  const prefetchHomeTarget = useCallback(async () => {
    if (!device) return;

    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const status = await getStatus(apBaseUrl(), device.deviceKey);
        setStatusData(status);

        if (status?.connected && status?.sta_ip) {
          const lanUrl = lanBaseUrl(status.sta_ip);
          homeTargetBaseUrlRef.current = lanUrl;
          await saveResolvedBaseUrl(lanUrl);

          try {
            const wifiText = await getWifiStatus(apBaseUrl(), device.deviceKey);
            setWifiStatus(wifiText);
          } catch {
            // ignore
          }

          return;
        }
      } catch {
        // ignore during handoff preparation
      }

      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }, [device, saveResolvedBaseUrl]);

  const handleOpenWifiSettings = async () => {
    if (settingsCountdown >= 0) return;

    setHandoffError("");

    try {
      await openWifiSettingsExternal();
    } catch {
      setHandoffError("Please open your phone Wi-Fi settings manually.");
    }
  };

  const verifyAfterSwitch = async () => {
    if (!device || !handoffMode) return;

    setHandoffBusy(true);
    setHandoffError("");

    const preferredBaseUrl =
      handoffMode === "smartlock"
        ? apBaseUrl()
        : homeTargetBaseUrlRef.current || device.baseUrl;

    const ok = await loadWifi({
      silent: true,
      preferredBaseUrl,
    });

    if (ok) {
      setHandoffVisible(false);
      setHandoffMode(null);
      setHandoffStep("open-settings");
      setHandoffMessage("");
      setHandoffError("");
      setSettingsCountdown(4);
    } else {
      setHandoffError(
        handoffMode === "home"
          ? "Still not reachable. Make sure your phone is connected to the same home Wi-Fi as the lock, then tap again."
          : "Still not reachable. Make sure your phone is connected to SMARTLOCK Wi-Fi, then tap again.",
      );
    }

    setHandoffBusy(false);
  };

  const handleScan = async () => {
    if (!device) return;

    try {
      setScanLoading(true);

      const baseUrl =
        handoffMode === "smartlock" ? apBaseUrl() : device.baseUrl;

      const result = await scanWifi(baseUrl, device.deviceKey);
      setNetworks(result);

      if (result.length === 0) {
        setSelectedSsid("");
        setPass("");
        setShowPassword(false);
      } else if (!result.some((item) => item.ssid === selectedSsid)) {
        setSelectedSsid("");
        setPass("");
        setShowPassword(false);
      }
    } catch (error: any) {
      showNonBlockingError(
        "Scan Error",
        error.message || "Failed to scan WiFi.",
      );
    } finally {
      setScanLoading(false);
    }
  };

  const handleSelectNetwork = (ssid: string, isConnectedRow: boolean) => {
    if (isConnectedRow) return;
    setSelectedSsid(ssid);
    setPass("");
    setShowPassword(false);
  };

  const handleConnect = async () => {
    if (!device) return;

    const targetSsid = selectedSsid.trim();

    if (!targetSsid) {
      showNonBlockingError(
        "Select Network",
        "Please scan and select a WiFi network.",
      );
      return;
    }

    try {
      setConnectLoading(true);

      const requestBaseUrl = device.baseUrl || apBaseUrl();
      await saveWifi(requestBaseUrl, device.deviceKey, targetSsid, pass);

      setSelectedSsid("");
      setPass("");
      setShowPassword(false);
      setHandoffError("");
      setHandoffMode("home");
      setHandoffStep("open-settings");
      setSettingsCountdown(4);
      setHandoffMessage(
        `The lock is joining "${targetSsid}". To continue controlling it, connect your phone to the same home Wi-Fi network as the lock.`,
      );
      setHandoffVisible(true);

      await prefetchHomeTarget();
    } catch (error: any) {
      showNonBlockingError(
        "Connect Error",
        error.message || "Failed to connect WiFi.",
      );
    } finally {
      setConnectLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!device) return;

    try {
      setDisconnectLoading(true);

      const requestBaseUrl = device.baseUrl || apBaseUrl();

      try {
        await clearWifi(requestBaseUrl, device.deviceKey);
      } catch (error: any) {
        const message = String(error?.message || "").toLowerCase();
        const looksLikeHandoff =
          message.includes("timed out") ||
          message.includes("request failed") ||
          message.includes("network request failed");

        if (!looksLikeHandoff) {
          throw error;
        }
      }

      await saveResolvedBaseUrl(apBaseUrl());
      homeTargetBaseUrlRef.current = "";

      setStatusData((prev: any) => ({
        ...(prev || {}),
        connected: false,
        sta_ip: "",
      }));
      setWifiStatus("");
      setNetworks([]);
      setSelectedSsid("");
      setPass("");
      setShowPassword(false);

      setHandoffError("");
      setHandoffMode("smartlock");
      setHandoffStep("open-settings");
      setSettingsCountdown(4);
      setHandoffMessage(
        "Home Wi-Fi was removed. To continue controlling the lock, connect your phone to SMARTLOCK Wi-Fi.",
      );
      setHandoffVisible(true);
    } catch (error: any) {
      showNonBlockingError(
        "Disconnect Error",
        error.message || "Failed to disconnect WiFi.",
      );
    } finally {
      setDisconnectLoading(false);
    }
  };

  const connectedSsid = useMemo(() => {
    const fromStatus =
      statusData?.ssid ||
      statusData?.sta_ssid ||
      statusData?.wifi_ssid ||
      statusData?.connected_ssid;

    if (fromStatus) return String(fromStatus).trim();
    return parseConnectedSsid(wifiStatus);
  }, [statusData, wifiStatus]);

  const staIp = useMemo(
    () => statusData?.sta_ip || statusData?.ip || "",
    [statusData],
  );

  const apIp = useMemo(
    () => statusData?.ap_ip || extractHostFromUrl(apBaseUrl()),
    [statusData],
  );

  const isStaConnected = useMemo(
    () => !!(statusData?.connected && staIp),
    [statusData, staIp],
  );

  const activeIpAddress = isStaConnected
    ? staIp
    : apIp || extractHostFromUrl(device?.baseUrl);

  if (!device) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText>Device not found.</ThemedText>
      </ThemedView>
    );
  }

  if (loading) {
    return (
      <ThemedView style={styles.container}>
        <WifiSkeleton />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 20}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.heroCard,
              isStaConnected ? styles.heroCardConnected : styles.heroCardAp,
            ]}
          >
            <View style={styles.heroHeader}>
              <View style={styles.heroHeaderLeft}>
                <ThemedText style={styles.heroTitle}>
                  {isStaConnected ? "Home WiFi Connected" : "AP Mode Active"}
                </ThemedText>
                <ThemedText style={styles.heroSubtitle}>
                  Pull down to refresh the latest network state.
                </ThemedText>
              </View>

              <View
                style={[
                  styles.heroStateBadge,
                  isStaConnected ? styles.badgeConnected : styles.badgeAp,
                ]}
              >
                <ThemedText
                  style={[
                    styles.heroStateBadgeText,
                    isStaConnected
                      ? styles.badgeConnectedText
                      : styles.badgeApText,
                  ]}
                >
                  {isStaConnected ? "Connected" : "AP"}
                </ThemedText>
              </View>
            </View>

            <View style={styles.heroInfoBlock}>
              <View style={styles.infoRow}>
                <ThemedText style={styles.infoLabel}>Device:</ThemedText>
                <ThemedText style={styles.infoValue}>{device.name}</ThemedText>
              </View>

              <View style={styles.infoRow}>
                <ThemedText style={styles.infoLabel}>ID:</ThemedText>
                <ThemedText style={styles.infoValue}>
                  {device.deviceId}
                </ThemedText>
              </View>

              <View style={styles.infoRow}>
                <ThemedText style={styles.infoLabel}>IP Address:</ThemedText>
                <ThemedText style={styles.infoValue}>
                  {activeIpAddress || "-"}
                </ThemedText>
              </View>
            </View>
          </View>

          <View style={styles.card}>
            <ThemedText style={styles.sectionTitle}>WiFi Status</ThemedText>

            <View style={styles.statusGrid}>
              <View style={styles.statusRow}>
                <ThemedText style={styles.statusLabel}>AP:</ThemedText>
                <ThemedText style={styles.statusApValue}>
                  {apIp || "-"}
                </ThemedText>
              </View>

              <View style={styles.statusRow}>
                <ThemedText style={styles.statusLabel}>STA:</ThemedText>
                <ThemedText style={styles.statusStaValue}>
                  {staIp || "Not connected"}
                </ThemedText>
              </View>

              {isStaConnected ? (
                <View style={styles.statusRow}>
                  <ThemedText style={styles.statusLabel}>WiFi Name:</ThemedText>
                  <ThemedText style={styles.infoValue}>
                    {connectedSsid || "-"}
                  </ThemedText>
                </View>
              ) : null}
            </View>

            {isStaConnected ? (
              <Pressable
                style={[
                  styles.disconnectButton,
                  disconnectLoading && styles.disabledButton,
                ]}
                disabled={isAnyBusy}
                onPress={handleDisconnect}
              >
                {disconnectLoading ? (
                  <ActivityIndicator color={COLORS.primaryText} size="small" />
                ) : (
                  <ThemedText style={styles.disconnectButtonText}>
                    Disconnect
                  </ThemedText>
                )}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderTextWrap}>
                <ThemedText style={styles.sectionTitle}>
                  Connect WiFi
                </ThemedText>
                <ThemedText style={styles.helperText}>
                  Scan, choose a network, then enter the password.
                </ThemedText>
              </View>

              <Pressable
                style={[
                  styles.scanButton,
                  scanLoading && styles.disabledButton,
                ]}
                disabled={isAnyBusy}
                onPress={handleScan}
              >
                {scanLoading ? (
                  <ActivityIndicator color={COLORS.primaryText} size="small" />
                ) : (
                  <ThemedText style={styles.scanButtonText}>Scan</ThemedText>
                )}
              </Pressable>
            </View>

            <View style={styles.networkBox}>
              <View style={styles.networkBoxHeader}>
                <ThemedText style={styles.networkBoxTitle}>
                  Saved Networks
                </ThemedText>
                <ThemedText style={styles.networkBoxSubtext}>
                  Connected WiFi is marked and cannot be selected again.
                </ThemedText>
              </View>

              {networks.length === 0 ? (
                <View style={styles.emptyNetworkBox}>
                  <Ionicons
                    name="wifi-outline"
                    size={18}
                    color={COLORS.muted}
                  />
                  <ThemedText style={styles.emptyNetworkText}>
                    No networks yet. Tap Scan.
                  </ThemedText>
                </View>
              ) : (
                <ScrollView
                  style={styles.networkList}
                  contentContainerStyle={styles.networkListContent}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {networks.map((item, index) => {
                    const isConnectedRow =
                      !!connectedSsid &&
                      isStaConnected &&
                      item.ssid === connectedSsid;
                    const isSelected =
                      item.ssid === selectedSsid && !isConnectedRow;

                    return (
                      <Pressable
                        key={`${item.ssid}-${index}`}
                        style={[
                          styles.networkItem,
                          isSelected && styles.networkItemSelected,
                          isConnectedRow && styles.networkItemConnected,
                        ]}
                        onPress={() =>
                          handleSelectNetwork(item.ssid, isConnectedRow)
                        }
                      >
                        <View style={styles.networkItemLeft}>
                          <Ionicons
                            name="wifi-outline"
                            size={16}
                            color={COLORS.text}
                          />
                          <View style={styles.networkTextWrap}>
                            <ThemedText style={styles.networkName}>
                              {item.ssid || "(Hidden network)"}
                            </ThemedText>
                            <ThemedText style={styles.networkMeta}>
                              RSSI: {item.rssi}
                            </ThemedText>
                          </View>
                        </View>

                        {isConnectedRow ? (
                          <View style={styles.connectedBadge}>
                            <ThemedText style={styles.connectedBadgeText}>
                              Connected
                            </ThemedText>
                          </View>
                        ) : (
                          <View style={styles.networkRight}>
                            <View
                              style={[
                                styles.securityBadge,
                                item.open
                                  ? styles.securityBadgeOpen
                                  : styles.securityBadgeSecure,
                              ]}
                            >
                              <ThemedText
                                style={[
                                  styles.securityBadgeText,
                                  item.open
                                    ? styles.securityBadgeTextOpen
                                    : styles.securityBadgeTextSecure,
                                ]}
                              >
                                {item.open ? "Open" : "Secure"}
                              </ThemedText>
                            </View>

                            <Ionicons
                              name={
                                isSelected
                                  ? "checkmark-circle"
                                  : "chevron-forward"
                              }
                              size={isSelected ? 18 : 16}
                              color={isSelected ? COLORS.ok : COLORS.muted}
                            />
                          </View>
                        )}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </View>

            {selectedSsid ? (
              <View style={styles.selectedWrap}>
                <View style={styles.selectedHeader}>
                  <ThemedText style={styles.selectedLabel}>
                    Selected Network
                  </ThemedText>
                  <ThemedText style={styles.selectedValue}>
                    {selectedSsid}
                  </ThemedText>
                </View>

                <View style={styles.passwordWrap}>
                  <TextInput
                    style={styles.passwordInput}
                    value={pass}
                    onChangeText={setPass}
                    placeholder="Enter password"
                    placeholderTextColor={COLORS.muted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                  />
                  <Pressable
                    style={styles.eyeButton}
                    onPress={() => setShowPassword((prev) => !prev)}
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={18}
                      color={COLORS.muted}
                    />
                  </Pressable>
                </View>

                <Pressable
                  style={[
                    styles.primaryButton,
                    connectLoading && styles.disabledButton,
                  ]}
                  disabled={isAnyBusy}
                  onPress={handleConnect}
                >
                  {connectLoading ? (
                    <ActivityIndicator color={COLORS.primaryText} />
                  ) : (
                    <ThemedText style={styles.primaryButtonText}>
                      Connect
                    </ThemedText>
                  )}
                </Pressable>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <Modal
          visible={handoffVisible}
          transparent
          animationType="fade"
          onRequestClose={() => {}}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalIconWrap}>
                <Ionicons
                  name={
                    handoffMode === "home" ? "home-outline" : "wifi-outline"
                  }
                  size={22}
                  color={COLORS.text}
                />
              </View>

              <ThemedText style={styles.modalTitle}>
                {handoffMode === "home"
                  ? "Connect to Home Wi-Fi"
                  : "Connect to SMARTLOCK Wi-Fi"}
              </ThemedText>

              <ThemedText style={styles.modalText}>{handoffMessage}</ThemedText>

              {handoffError ? (
                <View style={styles.modalErrorBox}>
                  <ThemedText style={styles.modalErrorText}>
                    {handoffError}
                  </ThemedText>
                </View>
              ) : null}

              <Pressable
                style={[
                  styles.modalPrimaryButton,
                  (handoffBusy || isCountingDown) && styles.modalDisabledButton,
                ]}
                disabled={handoffBusy || isCountingDown}
                onPress={
                  handoffStep === "open-settings"
                    ? handleOpenWifiSettings
                    : verifyAfterSwitch
                }
              >
                {handoffBusy ? (
                  <ActivityIndicator color={COLORS.primaryText} />
                ) : (
                  <ThemedText style={styles.modalPrimaryButtonText}>
                    {handoffStep === "open-settings"
                      ? settingsCountdown >= 0
                        ? String(settingsCountdown)
                        : "Open Wi-Fi Settings"
                      : "I already switched"}
                  </ThemedText>
                )}
              </Pressable>

              <ThemedText style={styles.modalHint}>
                {handoffStep === "open-settings"
                  ? settingsCountdown >= 0
                    ? "Please read the instructions. Wi-Fi Settings will unlock after the countdown."
                    : "You need to switch your phone Wi-Fi before continuing."
                  : "Tap the button after you finish changing your phone Wi-Fi."}
              </ThemedText>
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: 14,
    paddingBottom: 36,
    gap: 12,
  },

  heroCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  heroCardConnected: {
    backgroundColor: "rgba(81, 207, 102, 0.16)",
    borderColor: COLORS.ok,
  },
  heroCardAp: {
    backgroundColor: "rgba(255, 0, 0, 0.16)",
    borderColor: COLORS.danger,
  },
  heroHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 12,
  },
  heroHeaderLeft: {
    flex: 1,
  },
  heroTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  heroSubtitle: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 3,
  },
  heroStateBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
  badgeConnected: {
    backgroundColor: COLORS.ok,
    borderColor: COLORS.ok,
  },
  badgeAp: {
    backgroundColor: COLORS.danger,
    borderColor: COLORS.danger,
  },
  heroStateBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  badgeConnectedText: {
    color: COLORS.bg,
  },
  badgeApText: {
    color: COLORS.text,
  },
  heroInfoBlock: {
    gap: 8,
  },

  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.text,
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  infoLabel: {
    width: 84,
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  infoValue: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "600",
  },

  statusGrid: {
    gap: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  statusLabel: {
    width: 84,
    color: COLORS.muted,
    fontSize: 13,
    fontWeight: "700",
  },
  statusApValue: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: "700",
  },
  statusStaValue: {
    flex: 1,
    color: COLORS.ok,
    fontSize: 13,
    fontWeight: "700",
  },

  disconnectButton: {
    marginTop: 4,
    alignSelf: "flex-start",
    minWidth: 110,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  disconnectButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 13,
  },

  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  cardHeaderTextWrap: {
    flex: 1,
  },
  helperText: {
    marginTop: 2,
    color: COLORS.muted,
    fontSize: 12,
    lineHeight: 18,
  },

  scanButton: {
    minWidth: 74,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  scanButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 13,
  },

  networkBox: {
    backgroundColor: COLORS.inputBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
  },
  networkBoxHeader: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  networkBoxTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  networkBoxSubtext: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 2,
  },

  networkList: {
    maxHeight: 240,
  },
  networkListContent: {
    padding: 8,
    gap: 8,
  },
  networkItem: {
    minHeight: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  networkItemSelected: {
    borderColor: COLORS.ok,
  },
  networkItemConnected: {
    borderColor: COLORS.ok,
    backgroundColor: "rgba(81, 207, 102, 0.10)",
  },
  networkItemLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  networkTextWrap: {
    flex: 1,
  },
  networkName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  networkMeta: {
    color: COLORS.muted,
    fontSize: 11,
    marginTop: 2,
  },
  networkRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  securityBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
  },
  securityBadgeSecure: {
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  securityBadgeOpen: {
    borderColor: COLORS.ok,
    backgroundColor: COLORS.card,
  },
  securityBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  securityBadgeTextSecure: {
    color: COLORS.text,
  },
  securityBadgeTextOpen: {
    color: COLORS.ok,
  },

  connectedBadge: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.ok,
  },
  connectedBadgeText: {
    color: COLORS.bg,
    fontSize: 10,
    fontWeight: "800",
  },

  selectedWrap: {
    marginTop: 2,
    gap: 8,
  },
  selectedHeader: {
    gap: 2,
  },
  selectedLabel: {
    color: COLORS.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  selectedValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },

  passwordWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  passwordInput: {
    flex: 1,
    color: COLORS.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 14,
  },
  eyeButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  primaryButton: {
    height: 42,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: COLORS.primaryText,
    fontWeight: "800",
    fontSize: 14,
  },

  emptyNetworkBox: {
    minHeight: 120,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    gap: 8,
  },
  emptyNetworkText: {
    color: COLORS.muted,
    textAlign: "center",
    fontSize: 13,
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  modalIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignSelf: "center",
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  modalText: {
    color: COLORS.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  modalErrorBox: {
    borderWidth: 1,
    borderColor: COLORS.danger,
    backgroundColor: "rgba(255,0,0,0.12)",
    borderRadius: 12,
    padding: 10,
  },
  modalErrorText: {
    color: COLORS.text,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
  },
  modalPrimaryButton: {
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  modalPrimaryButtonText: {
    color: COLORS.primaryText,
    fontSize: 14,
    fontWeight: "800",
  },
  modalHint: {
    color: COLORS.muted,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
  },
  modalDisabledButton: {
    opacity: 0.55,
  },

  skeletonWrap: {
    padding: 14,
    gap: 12,
  },
  skeletonCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    opacity: 0.8,
  },

  disabledButton: {
    opacity: 0.7,
  },
});

import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import LottieView from "lottie-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  AppStateStatus,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDevices } from "@/contexts/DevicesContext";
import { apBaseUrl, pairStart } from "@/lib/smartlock-api";
import { COLORS } from "@/lib/theme";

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

export default function ConnectWifiScreen() {
  const { draft, setDraft } = useDevices();

  const [returnedFromSettings, setReturnedFromSettings] = useState(false);
  const [checking, setChecking] = useState(false);
  const [showRefresh, setShowRefresh] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState("");

  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const openedSettingsRef = useRef(false);
  const isNavigating = useRef(false);

  const contentTranslateY = useRef(new Animated.Value(100)).current;
  const buttonOpacity = useRef(new Animated.Value(0)).current;

  useFocusEffect(
    useCallback(() => {
      isNavigating.current = false;

      contentTranslateY.setValue(100);
      buttonOpacity.setValue(0);

      Animated.parallel([
        Animated.timing(contentTranslateY, {
          toValue: 0,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(buttonOpacity, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ]).start();

      return () => {};
    }, [buttonOpacity, contentTranslateY]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      if (
        openedSettingsRef.current &&
        prev.match(/inactive|background/) &&
        nextState === "active"
      ) {
        openedSettingsRef.current = false;
        setReturnedFromSettings(true);
      }
    });

    return () => sub.remove();
  }, []);

  const showErrorModal = useCallback((message: string) => {
    setModalMessage(message);
    setModalVisible(true);
    setShowRefresh(true);
  }, []);

  const hideErrorModal = useCallback(() => {
    setModalVisible(false);
  }, []);

  const runExitAndNavigate = useCallback(() => {
    if (isNavigating.current) return;
    isNavigating.current = true;

    Animated.parallel([
      Animated.timing(contentTranslateY, {
        toValue: 100,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.timing(buttonOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      router.push("/add-device/start-pairing");
    });
  }, [buttonOpacity, contentTranslateY]);

  const verifySmartlockConnection = useCallback(async () => {
    try {
      setChecking(true);

      const baseUrl = apBaseUrl();

      const result = await pairStart(baseUrl);

      if (!result?.ok) {
        throw new Error("Failed to reach SMARTLOCK.");
      }

      setDraft((prev) => ({
        ...prev,
        baseUrl,
        pairTtl: result.ttl,
      }));

      setShowRefresh(false);
      runExitAndNavigate();
    } catch {
      showErrorModal(
        "Still not connected to SMARTLOCK Wi-Fi. Make sure your phone is connected to SMARTLOCK, then try again.",
      );
    } finally {
      setChecking(false);
    }
  }, [runExitAndNavigate, setDraft, showErrorModal]);

  const handlePrimaryPress = useCallback(async () => {
    if (!returnedFromSettings) {
      try {
        setShowRefresh(false);
        openedSettingsRef.current = true;
        await openWifiSettingsExternal();
      } catch {
        openedSettingsRef.current = false;
        showErrorModal("Please open your phone Wi-Fi settings manually.");
      }
      return;
    }

    await verifySmartlockConnection();
  }, [returnedFromSettings, verifySmartlockConnection, showErrorModal]);

  return (
    <ThemedView style={styles.container}>
      <Animated.View
        style={[
          styles.content,
          {
            transform: [{ translateY: contentTranslateY }],
          },
        ]}
      >
        <View style={styles.animationWrap}>
          <LottieView
            source={require("@/assets/animations/wizard-connect.json")}
            autoPlay
            loop
            style={styles.animation}
          />
        </View>

        <View style={styles.textWrap}>
          <ThemedText style={styles.title}>
            Connect to SMARTLOCK Wi-Fi
          </ThemedText>

          <View style={styles.instructionsWrap}>
            <ThemedText style={styles.instruction}>
              1. Tap the{" "}
              <ThemedText style={styles.inlineButtonLabel}>
                [Open Wi-Fi Settings]
              </ThemedText>
            </ThemedText>

            <ThemedText style={styles.instruction}>
              2. Connect to{" "}
              <ThemedText style={styles.smartlockText}>"SMARTLOCK"</ThemedText>
            </ThemedText>

            <ThemedText style={styles.instruction}>
              3. Enter Password{" "}
              <ThemedText style={styles.passwordText}>12345678</ThemedText>
            </ThemedText>

            <ThemedText style={styles.instruction}>
              4. Come back here then tap{" "}
              <ThemedText style={styles.inlineButtonLabel}>
                [I&apos;m Connected]
              </ThemedText>
            </ThemedText>

            <ThemedText style={styles.instruction}>
              5. If not connected, tap the refresh icon below or go manually to
              Wi-Fi Settings and repeat the process
            </ThemedText>
          </View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.bottomArea, { opacity: buttonOpacity }]}>
        <Pressable
          style={[styles.primaryButton, checking && styles.disabledButton]}
          disabled={checking}
          onPress={handlePrimaryPress}
        >
          {checking ? (
            <ActivityIndicator color={COLORS.primaryText} />
          ) : (
            <ThemedText style={styles.primaryButtonText}>
              {returnedFromSettings ? "I’m Connected" : "Open Wi-Fi Settings"}
            </ThemedText>
          )}
        </Pressable>

        {showRefresh ? (
          <Pressable
            style={[
              styles.refreshIconButton,
              checking && styles.disabledButton,
            ]}
            disabled={checking}
            onPress={verifySmartlockConnection}
          >
            <Ionicons name="refresh-outline" size={24} color={COLORS.danger} />
          </Pressable>
        ) : null}
      </Animated.View>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={hideErrorModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconWrap}>
              <Ionicons
                name="alert-circle-outline"
                size={22}
                color={COLORS.text}
              />
            </View>

            <ThemedText style={styles.modalTitle}>Connection Error</ThemedText>

            <ThemedText style={styles.modalText}>{modalMessage}</ThemedText>

            <Pressable
              style={styles.modalPrimaryButton}
              onPress={hideErrorModal}
            >
              <ThemedText style={styles.modalPrimaryButtonText}>
                Okay
              </ThemedText>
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
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 28,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    alignItems: "flex-start",
    marginTop: -20,
  },
  animationWrap: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    backgroundColor: "transparent",
  },
  animation: {
    width: 280,
    height: 280,
    backgroundColor: "transparent",
  },
  textWrap: {
    width: "100%",
    alignItems: "flex-start",
    gap: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "left",
  },
  instructionsWrap: {
    width: "100%",
    gap: 12,
  },
  instruction: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "left",
  },
  inlineButtonLabel: {
    color: COLORS.text,
    fontWeight: "800",
  },
  smartlockText: {
    color: COLORS.ok,
    fontWeight: "800",
  },
  passwordText: {
    color: COLORS.danger,
    fontWeight: "800",
  },
  bottomArea: {
    marginTop: "auto",
    marginBottom: 90,
    gap: 12,
    alignItems: "center",
  },
  primaryButton: {
    width: "100%",
    backgroundColor: COLORS.text,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: COLORS.bg,
    fontWeight: "800",
    fontSize: 16,
  },
  refreshIconButton: {
    width: 42,
    height: 42,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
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
  disabledButton: {
    opacity: 0.7,
  },
});

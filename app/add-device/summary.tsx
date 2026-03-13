import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDevices } from "@/contexts/DevicesContext";
import { COLORS } from "@/lib/theme";

export default function SummaryScreen() {
  const { draft, addDevice, setDraft, resetDraft } = useDevices();

  const params = useLocalSearchParams<{
    deviceId?: string;
    deviceKey?: string;
    deviceName?: string;
    pin?: string;
    cloudId?: string;
  }>();

  const [saving, setSaving] = useState(false);

  const contentTranslateY = useRef(new Animated.Value(100)).current;
  const buttonOpacity = useRef(new Animated.Value(0)).current;

  const isNavigating = useRef(false);

  const effectiveDeviceId =
    typeof params.deviceId === "string" && params.deviceId.trim()
      ? params.deviceId.trim()
      : draft.deviceId || "";

  const effectiveDeviceKey =
    typeof params.deviceKey === "string" && params.deviceKey.trim()
      ? params.deviceKey.trim()
      : draft.deviceKey || "";

  const effectiveDeviceName =
    typeof params.deviceName === "string" && params.deviceName.trim()
      ? params.deviceName.trim()
      : draft.deviceName || "";

  const effectivePin =
    typeof params.pin === "string" && params.pin.trim()
      ? params.pin.trim()
      : draft.pin || "";

  const effectiveCloudId =
    typeof params.cloudId === "string" && params.cloudId.trim()
      ? params.cloudId.trim()
      : draft.cloudId || effectiveDeviceId || "";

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
    if (
      effectiveDeviceId ||
      effectiveDeviceKey ||
      effectiveDeviceName ||
      effectivePin ||
      effectiveCloudId
    ) {
      setDraft((prev) => ({
        ...prev,
        deviceId: effectiveDeviceId || prev.deviceId,
        deviceKey: effectiveDeviceKey || prev.deviceKey,
        deviceName: effectiveDeviceName || prev.deviceName,
        pin: effectivePin || prev.pin,
        cloudId: effectiveCloudId || prev.cloudId,
      }));
    }
  }, [
    effectiveDeviceId,
    effectiveDeviceKey,
    effectiveDeviceName,
    effectivePin,
    effectiveCloudId,
    setDraft,
  ]);

  const handleFinish = async () => {
    if (
      !effectiveDeviceKey ||
      !effectiveDeviceId ||
      !effectiveDeviceName ||
      !effectivePin
    ) {
      Alert.alert(
        "Missing Setup Data",
        "Some setup details are missing. Please repeat the pairing process.",
      );
      return;
    }

    try {
      setSaving(true);

      await addDevice({
        id: Date.now().toString(),
        name: effectiveDeviceName,
        baseUrl: draft.baseUrl,
        deviceId: effectiveDeviceId,
        deviceKey: effectiveDeviceKey,
        cloudId: effectiveCloudId,
        pinSet: true,
        createdAt: new Date().toISOString(),
        lastConnectionMode: "ap",
      });

      resetDraft();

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
        router.replace("/(tabs)/devices");
      });
    } catch (error: any) {
      Alert.alert("Save Failed", error?.message || "Failed to save device.");
    } finally {
      setSaving(false);
    }
  };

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
            source={require("@/assets/animations/wizard-summary.json")}
            autoPlay
            loop
            style={styles.animation}
          />
        </View>

        <ThemedText style={styles.title}>Setup Complete</ThemedText>

        <View style={styles.section}>
          <ThemedText style={styles.label}>Device Name</ThemedText>
          <ThemedText style={styles.value}>
            {effectiveDeviceName || "-"}
          </ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText style={styles.label}>Device ID</ThemedText>
          <ThemedText style={styles.value}>
            {effectiveDeviceId || "-"}
          </ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText style={styles.label}>Cloud ID</ThemedText>
          <ThemedText style={styles.value}>
            {effectiveCloudId || "-"}
          </ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText style={styles.label}>Keypad Controls</ThemedText>
          <ThemedText style={styles.help}>A = Enter PIN</ThemedText>
          <ThemedText style={styles.help}>B = Back</ThemedText>
          <ThemedText style={styles.help}>C = Clear</ThemedText>
          <ThemedText style={styles.help}>D = Lock</ThemedText>
          <ThemedText style={styles.help}>5#5* = Factory Reset</ThemedText>
        </View>
      </Animated.View>

      <Animated.View style={[styles.buttonWrap, { opacity: buttonOpacity }]}>
        <Pressable
          style={[styles.primaryButton, saving && styles.disabledButton]}
          onPress={handleFinish}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={COLORS.primaryText} />
          ) : (
            <ThemedText style={styles.primaryButtonText}>
              Return to Devices
            </ThemedText>
          )}
        </Pressable>
      </Animated.View>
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
    alignItems: "flex-start",
  },

  animationWrap: {
    width: "100%",
    alignItems: "center",
    marginBottom: 10,
  },

  animation: {
    width: 220,
    height: 220,
  },

  title: {
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.text,
    marginBottom: 20,
  },

  section: {
    width: "100%",
    marginBottom: 16,
  },

  label: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: "700",
  },

  value: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },

  help: {
    color: COLORS.text,
    fontSize: 15,
    lineHeight: 22,
  },

  buttonWrap: {
    marginTop: "auto",
    marginBottom: 90,
  },

  primaryButton: {
    backgroundColor: COLORS.text,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },

  primaryButtonText: {
    color: COLORS.bg,
    fontWeight: "800",
    fontSize: 16,
  },

  disabledButton: {
    opacity: 0.7,
  },
});

import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import LottieView from "lottie-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDevices } from "@/contexts/DevicesContext";
import { setPin } from "@/lib/smartlock-api";
import { COLORS } from "@/lib/theme";

export default function SetPinScreen() {
  const { draft, setDraft } = useDevices();
  const params = useLocalSearchParams<{
    deviceId?: string;
    deviceKey?: string;
    cloudId?: string;
  }>();

  const [loading, setLoading] = useState(false);
  const [showPin, setShowPin] = useState(false);

  const [deviceName, setDeviceName] = useState(draft.deviceName || "");
  const [pin, setPinValue] = useState(draft.pin || "");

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
    if (effectiveDeviceId || effectiveDeviceKey || effectiveCloudId) {
      setDraft((prev) => ({
        ...prev,
        deviceId: effectiveDeviceId || prev.deviceId,
        deviceKey: effectiveDeviceKey || prev.deviceKey,
        cloudId: effectiveCloudId || prev.cloudId,
      }));
    }
  }, [effectiveDeviceId, effectiveDeviceKey, effectiveCloudId, setDraft]);

  const handleChangePin = (text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, "").slice(0, 4);
    setPinValue(digitsOnly);
  };

  const runExitAndNavigate = (
    trimmedName: string,
    nextPin: string,
    nextDeviceId: string,
    nextDeviceKey: string,
    nextCloudId: string,
  ) => {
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
      router.push({
        pathname: "/add-device/summary",
        params: {
          deviceId: nextDeviceId,
          deviceKey: nextDeviceKey,
          deviceName: trimmedName,
          pin: nextPin,
          cloudId: nextCloudId,
        },
      });
    });
  };

  const handleSavePin = async () => {
    if (!effectiveDeviceKey) {
      Alert.alert("Missing Device Key", "Please pair the device again.");
      return;
    }

    const trimmedName = deviceName.trim();
    if (!trimmedName || pin.length !== 4) return;

    try {
      setLoading(true);

      await setPin(draft.baseUrl, effectiveDeviceKey, pin);

      setDraft((prev) => ({
        ...prev,
        deviceId: effectiveDeviceId || prev.deviceId,
        deviceKey: effectiveDeviceKey || prev.deviceKey,
        cloudId: effectiveCloudId || prev.cloudId,
        deviceName: trimmedName,
        pin,
      }));

      runExitAndNavigate(
        trimmedName,
        pin,
        effectiveDeviceId,
        effectiveDeviceKey,
        effectiveCloudId,
      );
    } catch (error: any) {
      Alert.alert("PIN Error", error?.message || "Failed to set PIN.");
    } finally {
      setLoading(false);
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
            source={require("@/assets/animations/wizard-enterpin.json")}
            autoPlay
            loop
            style={styles.animation}
          />
        </View>

        <View style={styles.textWrap}>
          <ThemedText style={styles.title}>Set PIN</ThemedText>
          <ThemedText style={styles.text}>
            Create a 4-digit PIN for this lock and give the device a name.
          </ThemedText>
        </View>

        <View style={styles.inputSection}>
          <ThemedText style={styles.inputLabel}>Device Name</ThemedText>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Front Door"
              placeholderTextColor={COLORS.muted}
              value={deviceName}
              onChangeText={setDeviceName}
              autoCapitalize="words"
              autoCorrect={false}
            />
          </View>
        </View>

        <View style={styles.inputSection}>
          <ThemedText style={styles.inputLabel}>PIN</ThemedText>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Enter 4-digit PIN"
              placeholderTextColor={COLORS.muted}
              value={pin}
              onChangeText={handleChangePin}
              keyboardType="number-pad"
              secureTextEntry={!showPin}
              maxLength={4}
              autoCorrect={false}
              autoCapitalize="none"
            />

            <Pressable
              style={styles.eyeButton}
              onPress={() => setShowPin((prev) => !prev)}
            >
              <Ionicons
                name={showPin ? "eye-off-outline" : "eye-outline"}
                size={20}
                color={COLORS.muted}
              />
            </Pressable>
          </View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.buttonWrap, { opacity: buttonOpacity }]}>
        <Pressable
          style={[
            styles.primaryButton,
            (loading || !deviceName.trim() || pin.length !== 4) &&
              styles.disabledButton,
          ]}
          onPress={handleSavePin}
          disabled={loading || !deviceName.trim() || pin.length !== 4}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.primaryText} />
          ) : (
            <ThemedText style={styles.primaryButtonText}>Save PIN</ThemedText>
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
    gap: 12,
    marginBottom: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "left",
  },
  text: {
    color: COLORS.muted,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "left",
  },
  inputSection: {
    width: "100%",
    gap: 8,
    marginBottom: 14,
  },
  inputLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.inputBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  input: {
    flex: 1,
    color: COLORS.text,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
  },
  eyeButton: {
    paddingHorizontal: 14,
    paddingVertical: 12,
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
    justifyContent: "center",
  },
  primaryButtonText: {
    color: COLORS.bg,
    fontWeight: "800",
    fontSize: 16,
  },
  disabledButton: {
    opacity: 0.55,
  },
});

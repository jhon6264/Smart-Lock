import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import LottieView from "lottie-react-native";
import React, { useCallback, useRef, useState } from "react";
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
import { pairVerify } from "@/lib/smartlock-api";
import { COLORS } from "@/lib/theme";

export default function VerifyCodeScreen() {
  const { draft, setDraft } = useDevices();

  const [loading, setLoading] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [code, setCode] = useState(draft.pairingCode ?? "");

  const contentTranslateY = useRef(new Animated.Value(100)).current;
  const buttonOpacity = useRef(new Animated.Value(0)).current;
  const isNavigating = useRef(false);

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

  const handleChangeCode = (text: string) => {
    const digitsOnly = text.replace(/[^0-9]/g, "").slice(0, 6);
    setCode(digitsOnly);
  };

  const handleVerifyCode = async () => {
    const trimmedCode = code.trim();
    if (trimmedCode.length !== 6) return;

    try {
      setLoading(true);

      const result = await pairVerify(draft.baseUrl, trimmedCode);

      setDraft((prev) => ({
        ...prev,
        pairingCode: trimmedCode,
        deviceId: result.deviceId,
        deviceKey: result.deviceKey,
        cloudId: result.deviceId,
      }));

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
          pathname: "/add-device/pin",
          params: {
            deviceId: result.deviceId,
            deviceKey: result.deviceKey,
            cloudId: result.deviceId,
          },
        });
      });
    } catch (error: any) {
      Alert.alert("Verification Failed", error?.message || "Invalid code.");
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
            source={require("@/assets/animations/wizard-enterOLEDcode.json")}
            autoPlay
            loop
            style={styles.animation}
          />
        </View>

        <View style={styles.textWrap}>
          <ThemedText style={styles.title}>Enter OLED Code</ThemedText>
          <ThemedText style={styles.text}>
            Enter the 6-digit code shown on the SMARTLOCK OLED display.
          </ThemedText>
        </View>

        <View style={styles.inputSection}>
          <ThemedText style={styles.inputLabel}>Code</ThemedText>

          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Enter 6-digit code"
              placeholderTextColor={COLORS.muted}
              value={code}
              onChangeText={handleChangeCode}
              keyboardType="number-pad"
              secureTextEntry={!showCode}
              maxLength={6}
              autoCorrect={false}
              autoCapitalize="none"
              textContentType="oneTimeCode"
              returnKeyType="done"
            />

            <Pressable
              style={styles.eyeButton}
              onPress={() => setShowCode((prev) => !prev)}
            >
              <Ionicons
                name={showCode ? "eye-off-outline" : "eye-outline"}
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
            (loading || code.trim().length !== 6) && styles.disabledButton,
          ]}
          onPress={handleVerifyCode}
          disabled={loading || code.trim().length !== 6}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.primaryText} />
          ) : (
            <ThemedText style={styles.primaryButtonText}>
              Verify Code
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
    letterSpacing: 2,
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

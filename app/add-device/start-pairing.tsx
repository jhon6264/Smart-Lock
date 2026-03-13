import { router, useFocusEffect } from "expo-router";
import LottieView from "lottie-react-native";
import React, { useCallback, useRef, useState } from "react";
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
import { pairStart } from "@/lib/smartlock-api";
import { COLORS } from "@/lib/theme";

export default function StartPairingScreen() {
  const { draft, setDraft } = useDevices();
  const [loading, setLoading] = useState(false);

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

  const runExitAndNavigate = () => {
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
      router.push("/add-device/verify-code");
    });
  };

  const handleEnterCode = async () => {
    try {
      setLoading(true);

      const result = await pairStart(draft.baseUrl);

      if (!result.ok) {
        throw new Error("Failed to start pairing");
      }

      setDraft((prev) => ({
        ...prev,
        pairTtl: result.ttl,
      }));

      runExitAndNavigate();
    } catch (error: any) {
      Alert.alert(
        "Pairing Failed",
        error.message ||
          "Could not start pairing. Make sure you are connected to SMARTLOCK WiFi.",
      );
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
            source={require("@/assets/animations/wizard-pairing.json")}
            autoPlay
            loop
            style={styles.animation}
          />
        </View>

        <View style={styles.textWrap}>
          <ThemedText style={styles.title}>Start Pairing</ThemedText>
          <ThemedText style={styles.text}>
            The code will be generated on the SMARTLOCK OLED screen. Tap the
            [Enter Code] button to continue.
          </ThemedText>
        </View>
      </Animated.View>

      <Animated.View style={[styles.buttonWrap, { opacity: buttonOpacity }]}>
        <Pressable
          style={[styles.primaryButton, loading && styles.disabledButton]}
          onPress={handleEnterCode}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={COLORS.primaryText} />
          ) : (
            <ThemedText style={styles.primaryButtonText}>
              Enter the Code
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
    alignItems: "center",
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
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 8,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: COLORS.text,
    textAlign: "center",
  },
  text: {
    color: COLORS.muted,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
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
    opacity: 0.7,
  },
});

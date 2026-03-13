import { Stack, useSegments } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";

import { COLORS } from "@/lib/theme";

const STEP_ORDER = [
  "index",
  "connect",
  "start-pairing",
  "verify-code",
  "pin",
  "summary",
] as const;

function StepDots() {
  const segments = useSegments();
  const currentRoute = segments[segments.length - 1] ?? "index";

  const activeIndex = Math.max(
    0,
    STEP_ORDER.findIndex((step) => step === currentRoute),
  );

  return (
    <View pointerEvents="none" style={styles.dotsWrap}>
      <View style={styles.dotsRow}>
        {STEP_ORDER.map((_, index) => (
          <View
            key={index}
            style={[styles.dot, index === activeIndex && styles.dotActive]}
          />
        ))}
      </View>
    </View>
  );
}

export default function AddDeviceLayout() {
  return (
    <View style={styles.container}>
      <View style={styles.stackWrap}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "slide_from_right",
            gestureEnabled: false,
            contentStyle: {
              backgroundColor: COLORS.bg,
            },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="connect" />
          <Stack.Screen name="start-pairing" />
          <Stack.Screen name="verify-code" />
          <Stack.Screen name="pin" />
          <Stack.Screen name="summary" />
        </Stack>
      </View>

      <StepDots />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  stackWrap: {
    flex: 1,
  },
  dotsWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.border,
  },
  dotActive: {
    backgroundColor: COLORS.text,
    width: 9,
    height: 9,
  },
});

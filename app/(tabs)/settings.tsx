import React from "react";
import { StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDevices } from "@/contexts/DevicesContext";
import { COLORS } from "@/lib/theme";

export default function SettingsScreen() {
  const { activeDevice } = useDevices();

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Settings</ThemedText>

      <View style={styles.card}>
        <ThemedText style={styles.label}>Active Device</ThemedText>
        <ThemedText style={styles.value}>
          {activeDevice ? activeDevice.name : "No device selected"}
        </ThemedText>
      </View>

      <View style={styles.card}>
        <ThemedText style={styles.label}>Note</ThemedText>
        <ThemedText style={styles.note}>
          Later we can place app settings here and move lock-specific controls
          to a per-device screen.
        </ThemedText>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    padding: 16,
    gap: 16,
  },
  card: {
    backgroundColor: COLORS.card,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  label: {
    color: COLORS.muted,
    marginBottom: 8,
  },
  value: {
    fontSize: 18,
    fontWeight: "700",
  },
  note: {
    color: COLORS.muted,
    lineHeight: 22,
  },
});

import { router } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import { useDevices } from "@/contexts/DevicesContext";
import { COLORS } from "@/lib/theme";

export default function DevicesScreen() {
  const { devices, activeDeviceId, setActiveDevice, loading } = useDevices();

  if (loading) {
    return (
      <ThemedView style={styles.center}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      {devices.length === 0 ? (
        <View style={styles.emptyCard}>
          <ThemedText style={styles.emptyTitle}>
            No paired devices yet
          </ThemedText>
          <ThemedText style={styles.emptyText}>
            Pair your first SMARTLOCK to start controlling it.
          </ThemedText>
        </View>
      ) : (
        <FlatList
          data={devices}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isWifiConnected =
              item.baseUrl && item.baseUrl !== "http://192.168.4.1";

            return (
              <Pressable
                style={styles.deviceCard}
                onPress={async () => {
                  await setActiveDevice(item.id);
                  router.push({
                    pathname: "/device/[id]",
                    params: { id: item.id },
                  });
                }}
              >
                <ThemedText style={styles.deviceName} numberOfLines={2}>
                  {item.name}
                </ThemedText>

                <ThemedText style={styles.deviceMeta} numberOfLines={1}>
                  ID: {item.deviceId || "No Device ID"}
                </ThemedText>

                <ThemedText
                  style={[
                    styles.statusText,
                    isWifiConnected ? styles.statusOk : styles.statusAp,
                  ]}
                >
                  {isWifiConnected ? "WiFi Connected" : "AP Mode"}
                </ThemedText>

                {item.id === activeDeviceId ? (
                  <View style={styles.activeDot} />
                ) : null}
              </Pressable>
            );
          }}
          ListFooterComponent={
            <Pressable
              style={styles.addButton}
              onPress={() => router.push("/add-device")}
            >
              <ThemedText style={styles.addButtonText}>Add Device</ThemedText>
            </Pressable>
          }
        />
      )}

      {devices.length === 0 ? (
        <Pressable
          style={styles.addButton}
          onPress={() => router.push("/add-device")}
        >
          <ThemedText style={styles.addButtonText}>Add Device</ThemedText>
        </Pressable>
      ) : null}
    </ThemedView>
  );
}

const CARD_GAP = 12;
const CARD_WIDTH_GAP = CARD_GAP / 2;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 20,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.bg,
  },
  listContent: {
    paddingBottom: 20,
  },
  columnWrapper: {
    gap: CARD_GAP,
    marginBottom: CARD_GAP,
  },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  emptyText: {
    color: COLORS.muted,
  },
  deviceCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    minHeight: 120,
    justifyContent: "space-between",
    marginHorizontal: CARD_WIDTH_GAP / 2,
    position: "relative",
  },
  deviceName: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 8,
  },
  deviceMeta: {
    fontSize: 13,
    color: COLORS.muted,
    marginBottom: 10,
  },
  statusText: {
    fontSize: 13,
    fontWeight: "700",
  },
  statusAp: {
    color: COLORS.danger,
  },
  statusOk: {
    color: COLORS.ok,
  },
  activeDot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: COLORS.ok,
  },
  addButton: {
    backgroundColor: COLORS.text,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  addButtonText: {
    color: COLORS.bg,
    fontWeight: "700",
    fontSize: 15,
  },
});

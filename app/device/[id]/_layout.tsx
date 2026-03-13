import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { ThemedText } from "@/components/themed-text";
import { DeviceDetailsProvider } from "@/contexts/DeviceDetailsContext";
import { COLORS } from "@/lib/theme";

function DeviceTabsHeader({ title }: { title: string }) {
  const router = useRouter();

  return (
    <View style={styles.header}>
      <Pressable style={styles.headerSide} onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={18} color={COLORS.text} />
        <ThemedText style={styles.backText}>Devices</ThemedText>
      </Pressable>

      <View style={styles.headerCenter}>
        <ThemedText style={styles.headerTitle}>{title}</ThemedText>
      </View>

      <View style={styles.headerSideRight} />
    </View>
  );
}

export default function DeviceLayout() {
  return (
    <DeviceDetailsProvider>
      <View style={styles.screen}>
        <Tabs
          detachInactiveScreens={false}
          screenOptions={{
            headerShown: true,
            header: ({ options }) => (
              <DeviceTabsHeader title={String(options.title ?? "")} />
            ),
            headerStyle: {
              backgroundColor: COLORS.bg,
            },
            sceneStyle: {
              backgroundColor: COLORS.bg,
            },
            tabBarStyle: {
              backgroundColor: COLORS.bg,
              borderTopColor: COLORS.border,
            },
            tabBarActiveTintColor: COLORS.text,
            tabBarInactiveTintColor: COLORS.muted,
            tabBarHideOnKeyboard: true,
          }}
        >
          <Tabs.Screen
            name="index"
            options={{
              title: "Control",
              tabBarIcon: ({ color, size }) => (
                <Ionicons
                  name="lock-closed-outline"
                  size={size}
                  color={color}
                />
              ),
            }}
          />

          <Tabs.Screen
            name="security"
            options={{
              title: "Security",
              tabBarIcon: ({ color, size }) => (
                <Ionicons
                  name="shield-checkmark-outline"
                  size={size}
                  color={color}
                />
              ),
            }}
          />

          <Tabs.Screen
            name="wifi"
            options={{
              title: "WiFi",
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="wifi-outline" size={size} color={color} />
              ),
            }}
          />

          <Tabs.Screen
            name="history"
            options={{
              title: "History",
              tabBarIcon: ({ color, size }) => (
                <Ionicons name="time-outline" size={size} color={color} />
              ),
            }}
          />
        </Tabs>
      </View>
    </DeviceDetailsProvider>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    height: 92,
    backgroundColor: COLORS.bg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: 16,
    paddingTop: 42,
    flexDirection: "row",
    alignItems: "center",
  },
  headerSide: {
    width: 96,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  backText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  headerSideRight: {
    width: 96,
  },
});

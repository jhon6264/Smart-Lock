import { DevicesProvider } from "@/contexts/DevicesContext";
import { COLORS } from "@/lib/theme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect } from "react";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    ...MaterialCommunityIcons.font,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <DevicesProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "slide_from_right",
          contentStyle: {
            backgroundColor: COLORS.bg,
          },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="device/[id]" />
        <Stack.Screen name="add-device" />
        <Stack.Screen name="modal" />
      </Stack>
    </DevicesProvider>
  );
}

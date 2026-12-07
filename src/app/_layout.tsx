import { Stack } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppProvider } from "../state/AppProvider";
import { reportCrash } from "../services/telemetry";
import { C } from "../theme";

/**
 * A render error anywhere under the root layout lands here instead of becoming an uncaught JS
 * fatal, which React Native reports through a native TurboModule and turns into a launch crash.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  reportCrash(error);
  return (
    <View style={{ flex: 1, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={{ color: "#fff", fontSize: 18, marginBottom: 12 }}>CramJam hit a problem starting up.</Text>
      <Pressable onPress={() => { void retry(); }} accessibilityRole="button"><Text style={{ color: "#fff", fontSize: 16, textDecorationLine: "underline" }}>Try again</Text></Pressable>
    </View>
  );
}

export default function Layout() {
  return (
    <AppProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink } }}>
        <Stack.Screen name="paywall" options={{ presentation: "modal" }} />
      </Stack>
    </AppProvider>
  );
}

import { Stack } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AppProvider } from "../state/AppProvider";
import { reportCrash } from "../services/telemetry";
import { appStorage } from "../lib/storage";
import { repairStored } from "../core/repair";
import { C } from "../theme";

/**
 * A render error anywhere under the root layout lands here instead of becoming an uncaught JS
 * fatal, which React Native reports through a native TurboModule and turns into a launch crash.
 */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  reportCrash(error);
  return (
    <View style={{ flex: 1, backgroundColor: C.ink, alignItems: "center", justifyContent: "center", padding: 24 }}>
      <Text style={{ color: "#fff", fontSize: 18, marginBottom: 12 }}>FinaleIt hit a problem starting up.</Text>
      <Pressable onPress={() => { void retry(); }} accessibilityRole="button"><Text style={{ color: "#fff", fontSize: 16, textDecorationLine: "underline" }}>Try again</Text></Pressable>
      <Pressable onPress={() => { void repairStored(appStorage).catch(() => []).then(() => retry()); }} accessibilityRole="button" style={{ marginTop: 18 }}><Text style={{ color: "#fff", fontSize: 16, textDecorationLine: "underline" }}>Check saved data, set aside anything unreadable, and try again</Text></Pressable>
      <Text style={{ color: "#fff", opacity: 0.7, fontSize: 13, marginTop: 10, textAlign: "center" }}>FinaleIt sets unreadable records aside when it can. Quarantine storage is limited.</Text>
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

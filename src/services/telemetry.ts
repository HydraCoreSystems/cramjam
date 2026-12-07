import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import { AppState as RNAppState, Platform } from "react-native";
import { dayKey } from "../core/dates";
import { SERVER_BASE } from "../core/links";
import { Telemetry, TelemetryPayload, TelemetrySink } from "../core/telemetry";
import { appStorage } from "../lib/storage";

const INSTALL_KEY = "cj.v1.install";

/** Sends to our own server. No third party sees an event, and a failure is silent. */
const sink: TelemetrySink = {
  async send(payload: TelemetryPayload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(`${SERVER_BASE}/v1/telemetry`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: controller.signal,
      });
      return res.ok;
    } catch { return false; } finally { clearTimeout(timer); }
  },
};

let instance: Telemetry | null = null;

export async function startTelemetry(): Promise<Telemetry> {
  if (instance) return instance;
  let install = await appStorage.getString(INSTALL_KEY);
  if (!install) { install = Crypto.randomUUID(); appStorage.setString(INSTALL_KEY, install); }
  const t = new Telemetry(sink, {
    install, version: Constants.expoConfig?.version ?? "0", platform: Platform.OS, day: () => dayKey(Date.now()),
  });
  instance = t;
  // Uncaught JS errors become crash reports, then the default handler still runs so behavior is unchanged.
  const g = globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } };
  const prev = g.ErrorUtils?.getGlobalHandler();
  g.ErrorUtils?.setGlobalHandler((e, fatal) => { t.crash(e, !!fatal); void t.flush(); prev?.(e, fatal); });
  RNAppState.addEventListener("change", s => { if (s === "background") void t.flush(); });
  t.track("app_open");
  void t.flush();
  return t;
}

/** For the error boundary, which renders outside the provider. */
export function reportCrash(error: unknown) { instance?.crash(error, true); void instance?.flush(); }
export const track = (name: Parameters<Telemetry["track"]>[0], tag?: string) => instance?.track(name, tag);

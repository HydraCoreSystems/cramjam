import { Platform } from "react-native";
import { AuthPort } from "../core/store";
import { appleAuth } from "./auth";
import { googleAuth } from "./googleAuth";

export type AccountAuth = AuthPort & { getToken(): Promise<string | null> };

/** One account per platform, one slot on the server: Apple on iOS, Google on Android. */
export const accountAuth: AccountAuth = Platform.OS === "android" ? googleAuth : appleAuth;
export const accountProvider = (): "Apple" | "Google" => (Platform.OS === "android" ? "Google" : "Apple");

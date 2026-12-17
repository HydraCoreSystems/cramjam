import * as Apple from "expo-apple-authentication";
import { Platform, View } from "react-native";
import { useStore } from "../state/AppProvider";
import { googleSupported } from "../services/googleAuth";
import { Btn, Note } from "./ui";

/** The one account on this platform: Apple on iPhone and iPad, Google on Android. */
export const signInProvider = (): "Apple" | "Google" => (Platform.OS === "ios" ? "Apple" : "Google");

/** Sign in before the first Study Build: Apple on iPhone and iPad, Google on Android. It is the only account. */
export function SignIn({ onDone, why }: { onDone: () => void; why?: string }) {
  const store = useStore();
  if (Platform.OS === "android") {
    if (!googleSupported()) {
      return <Note tone="warn" title="GOOGLE SIGN IN IS NOT SET UP">This copy of FinaleIt can't sign you in with Google, so it can't make new study sets. Everything you've already built still works.</Note>;
    }
    return (
      <View style={{ gap: 10 }}>
        <Note title="ONE QUICK STEP">{why ?? "Sign in with Google before your first Study Build."} It is the only account: no password, no card. It lets FinaleIt keep your allowance straight.</Note>
        <Btn label="SIGN IN WITH GOOGLE" onPress={async () => { if (await store.signIn()) onDone(); }} />
      </View>
    );
  }
  if (Platform.OS !== "ios") {
    return <Note tone="warn" title="SIGN IN">Making a new study set needs an account, which is available in the iPhone, iPad and Android apps. Everything you've already built still works here.</Note>;
  }
  return (
    <View style={{ gap: 10 }}>
      <Note title="ONE QUICK STEP">{why ?? "Sign in with Apple before your first Study Build."} It is the only account: no password, no email, no card. It lets FinaleIt keep your allowance straight.</Note>
      <Apple.AppleAuthenticationButton
        buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={Apple.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={16}
        style={{ height: 54 }}
        onPress={async () => { if (await store.signIn()) onDone(); }}
      />
    </View>
  );
}

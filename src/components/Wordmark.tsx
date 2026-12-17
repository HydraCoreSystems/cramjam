import { Text, TextStyle } from "react-native";
import { C } from "../theme";

/** The FinaleIt wordmark: Final and It in the standard text color, with the e in blue. */
export function Wordmark({ size = 18, style }: { size?: number; style?: TextStyle }) {
  return (
    <Text accessibilityLabel="FinaleIt" style={[{ color: C.white, fontWeight: "900", fontSize: size, letterSpacing: 1 }, style]}>
      Final<Text style={{ color: C.blue }}>e</Text>It
    </Text>
  );
}

import { Text, TextStyle } from "react-native";
import { C } from "../theme";

/** The Finale wordmark: the name in the standard text color, with the final e in blue. */
export function Wordmark({ size = 18, style }: { size?: number; style?: TextStyle }) {
  return (
    <Text accessibilityLabel="Finale" style={[{ color: C.white, fontWeight: "900", fontSize: size, letterSpacing: 1 }, style]}>
      Final<Text style={{ color: C.blue }}>e</Text>
    </Text>
  );
}

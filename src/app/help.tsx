import { router } from "expo-router";
import { Linking, Platform } from "react-native";
import { Card } from "../components/Card";
import { Body, Btn, H1, Kicker, Note, Screen } from "../components/ui";
import { SUPPORT_URL } from "../core/links";
import { helpCards } from "../core/tourCopy";

/** Answers to common questions. One scroll, seven cards, no search. */
export default function Help() {
  return (
    <Screen>
      <Kicker>HOW FINALEIT WORKS</Kicker>
      <H1>Answers to common questions</H1>
      {helpCards(Platform.OS).map(card => (
        <Card key={card.id} title={card.title}>
          {card.paragraphs.map((p, i) => <Body key={i}>{p}</Body>)}
          {card.note ? <Note tone="info">{card.note}</Note> : null}
          {card.action === "tour" ? <Btn kind="ghost" label="REPLAY THE TOUR" onPress={() => router.push("/welcome")} /> : null}
          {card.action === "support" ? <Btn label="GET HELP" onPress={() => void Linking.openURL(SUPPORT_URL)} /> : null}
        </Card>
      ))}
    </Screen>
  );
}

import { router } from "expo-router";
import { useState } from "react";
import { Card } from "../components/Card";
import { Body, Btn, Kicker, Label, Screen } from "../components/ui";
import { TOUR } from "../core/tourCopy";
import { track } from "../services/telemetry";
import { useStore } from "../state/AppProvider";
import { C } from "../theme";

/** The five screen walkthrough. Shown once on a brand new device, and replayable from Settings and Help. */
export default function Welcome() {
  const store = useStore();
  const [step, setStep] = useState(0);
  const screen = TOUR[step];
  const last = step === TOUR.length - 1;

  const finish = async () => {
    await store.setSettings({ tourSeen: true });
    track("tour_done");
    router.replace("/");
  };

  return (
    <Screen back={false}>
      <Kicker>{`HOW FINALEIT WORKS, ${step + 1} OF ${TOUR.length}`}</Kicker>
      <Card title={screen.title} accent={C.yellow}>
        <Body>{screen.body}</Body>
      </Card>
      <Btn label={screen.button} onPress={() => (last ? void finish() : setStep(step + 1))} />
      {step > 0 ? <Btn kind="ghost" label="SKIP" onPress={() => void finish()} /> : null}
      <Label>{TOUR.map((_, i) => (i === step ? "●" : "○")).join(" ")}</Label>
    </Screen>
  );
}

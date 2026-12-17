import { router } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Card } from "../components/Card";
import { openPaywall } from "../components/Paywall";
import { SignIn } from "../components/SignIn";
import { Body, Btn, Chip, Field, H1, Kicker, Label, Note, Row, Screen } from "../components/ui";
import { guessCourseForText } from "../core/intakeMatch";
import { MAX_BUILD_CHARS, MIN_BUILD_CHARS, capText } from "../core/limits";
import { allowanceView, realCourses } from "../core/selectors";
import { LectureRecorder } from "../components/LectureRecorder";
import { fromAudioFile, fromFile, fromPhoto, transcribeFile } from "../services/intake";
import { DoorHost, finishSignIn, freeAudioClosed, runDoor } from "../core/doors";
import { useApp } from "../state/AppProvider";
import { C } from "../theme";

export default function Build() {
  const { store, state, now } = useApp();
  const [text, setText] = useState("");
  const [topic, setTopic] = useState("");
  const [label, setLabel] = useState("");
  const [courseId, setCourseId] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "bad" | "warn" | "info"; text: string } | null>(null);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [busyAudio, setBusyAudio] = useState(false);
  const tier: "free" | "pro" = store.isPro() ? "pro" : "free";
  const noFreeAudio = freeAudioClosed(tier, state.freeAudio);
  const pending = useRef<null | (() => Promise<Awaited<ReturnType<typeof fromFile>>>)>(null);

  const topicOnly = text.trim().length === 0 && topic.trim().length > 1;
  const material = topicOnly ? `Topic: ${topic.trim()}` : text;
  const capped = useMemo(() => capText(material, MAX_BUILD_CHARS), [material]);
  const realList = useMemo(() => realCourses(state), [state]);
  const guess = useMemo(() => guessCourseForText(material, realList), [material, realList]);
  const chosen = courseId === undefined ? guess : courseId;
  const needsPick = realList.length > 1 && chosen == null;
  const enough = topicOnly || capped.text.length >= MIN_BUILD_CHARS;
  const allowance = allowanceView(state, now);

  const take = async (r: Awaited<ReturnType<typeof fromFile>>) => {
    if (!r.ok) {
      if (r.needsSignIn) { pending.current = r.retry ?? null; setNeedSignIn(true); setMsg({ tone: "info", text: r.retry ? "Sign in below. FinaleIt will finish the same file or recording as soon as you are signed in. Nothing was spent." : "Sign in below, then choose the file or recording again. Nothing was spent." }); return; }
      if (!r.cancelled) setMsg({ tone: "warn", text: r.message });
      return;
    }
    setMsg(null);
    setText(prev => (prev.trim() ? `${prev.trim()}\n\n${r.text}` : r.text));
    setLabel(r.label);
  };

  const door: DoorHost = {
    isSignedIn: () => store.isSignedIn(),
    needSignIn: (job, notice) => { pending.current = job; setNeedSignIn(true); setMsg({ tone: "info", text: notice }); },
    result: r => void take(r),
  };
  /** The build that was waiting for an account, with the exact material and class it was started with. */
  const buildJob = useRef<null | { text: string; courseId: string | null }>(null);

  const go = async (snapshot?: { text: string; courseId: string | null }) => {
    const job = snapshot ?? { text: material, courseId: chosen ?? null };
    setBusy(true);
    setMsg(null);
    setNeedSignIn(false);
    const out = await store.runBuild(job);
    setBusy(false);
    switch (out.status) {
      case "ok":
      case "cached": router.replace({ pathname: "/builds/[id]", params: { id: out.build.id } }); return;
      case "paywall": openPaywall(out.reason); return;
      case "needs-signin": buildJob.current = job; setNeedSignIn(true); setMsg({ tone: "info", text: "Sign in below. FinaleIt will make this same study set as soon as you are signed in. Nothing was spent." }); return;
      case "busy": return;
      default: setMsg({ tone: out.status === "invalid" ? "warn" : "bad", text: out.message });
    }
  };

  return (
    <Screen>
      <Kicker>STUDY BUILD</Kicker>
      <H1>Make a Study Build</H1>
      <Body>One source becomes a summary, flashcards, a practice quiz, likely questions, and a facts sheet. One build, one pass.</Body>

      {realList.length === 0 ? (
        <Note tone="info" title="NO CLASS YET">Builds can stand alone, but your course dates, plan and weak spot report work best once you add a syllabus. Syllabus setup is free.</Note>
      ) : (
        <>
          <Label>FILE IT UNDER</Label>
          <Row wrap>
            {realList.map(c => <Chip key={c.id} label={c.name} selected={chosen === c.id} onPress={() => setCourseId(c.id)} />)}
            <Chip label="NO CLASS" selected={chosen === null && courseId === null} onPress={() => setCourseId(null)} color={C.violet} />
          </Row>
          {guess && courseId === undefined ? <Body>Filed under your class automatically. Change it above if that is wrong.</Body> : null}
          {needsPick ? <Note tone="warn">Pick which class this belongs to.</Note> : null}
        </>
      )}

      <Card title="ADD YOUR MATERIAL" accent={C.yellow}>
        <Btn label="PHOTO OF NOTES" onPress={async () => take(await fromPhoto("camera"))} />
        <Btn kind="violet" label="PHOTOS FROM LIBRARY" onPress={async () => take(await fromPhoto("library"))} />
        <Btn kind="ghost" label="PDF OR POWERPOINT (NEEDS SIGN IN)" onPress={() => void runDoor(door, true, () => fromFile("remote"))} />
        <Btn kind="ghost" label="TEXT FILE, WORD FILE OR SCREENSHOT" onPress={() => void runDoor(door, false, () => fromFile("local"))} />
        <Body>Photos, screenshots, text files and Word files are read on your device. Only the text is sent, never the photo. PDFs and PowerPoint (.pptx) files are sent to FinaleIt's server for temporary processing. Using Google Slides? Export it as a PDF or PPTX, then pick that file here.</Body>
      </Card>
      <Card title="A LECTURE RECORDING">
        {noFreeAudio ? <Note tone="info">Lecture transcription is part of FinaleIt Pro for now, or FinaleIt cannot confirm it for your account yet. You can paste the lecture text below instead, and that works on the free plan. Nothing is uploaded and nothing is spent.</Note> : (<>
        <LectureRecorder
          onProblem={text => setMsg({ tone: "warn", text })}
          beforeStart={async () => { if (await store.isSignedIn()) return true; door.needSignIn(null, "Sign in below, then tap RECORD again. Nothing has been recorded, uploaded or spent."); return false; }}
          onDone={async rec => {
            setBusyAudio(true);
            take(await transcribeFile({ uri: rec.uri, name: "lecture.m4a" }, rec.seconds, tier));
            setBusyAudio(false);
          }}
        />
        <Btn kind="ghost" label="PICK AN AUDIO FILE" busy={busyAudio} onPress={async () => { setBusyAudio(true); await runDoor(door, true, () => fromAudioFile(tier)); setBusyAudio(false); }} />
        <Body>A recording is uploaded temporarily to FinaleIt's server to be turned into text, and FinaleIt attempts to delete it after processing. A failed or abandoned upload can remain until cleanup. The text it produces stays on this device. Transcribing never uses a Study Build, and it can take a minute or two. mp3, m4a, wav, mp4 and webm files work, up to 60 minutes or 25 MB each.</Body>
        </>)}
      </Card>
      <Card title="PASTE TEXT">
        <Field multiline value={text} onChangeText={t => { setText(t); setLabel(""); }} placeholder="Paste your notes or slide text" style={{ minHeight: 160 }} />
        {label ? <Label>{`LOADED: ${label.toUpperCase()}`}</Label> : null}
      </Card>
      <Card title="OR TYPE A TOPIC">
        <Field value={topic} onChangeText={setTopic} placeholder="Example: the Krebs cycle" />
        {topicOnly ? <Note tone="warn">With a topic and no material, the set comes from general knowledge, not from your class. Add your notes for questions that match your exam.</Note> : null}
      </Card>

      <Note tone="info" title="WHERE YOUR MATERIAL GOES">To make your study set, the text of your material is sent to FinaleIt's AI service. FinaleIt keeps a durable server request record with the generated study set for 7 days so the same request can be retried. A separate content cache lasts up to 30 minutes. Monthly usage counts are stored separately. Files you pick for reading and audio you record or pick for transcription are uploaded temporarily to FinaleIt's server for that one job and FinaleIt attempts to delete the uploads after processing. Failed or abandoned uploads can remain until cleanup.</Note>
      {capped.truncated ? <Note tone="warn">Your material is {capped.originalLength.toLocaleString()} characters. FinaleIt uses the first {capped.text.length.toLocaleString()}. Split the rest into a second build.</Note> : null}
      {msg ? <Note tone={msg.tone} title={msg.tone === "bad" ? "THIS BUILD DID NOT FINISH" : undefined}>{msg.text}</Note> : null}
      {needSignIn ? <SignIn why="Making a study set happens on FinaleIt's server, which needs your account first. Reading a photo or pasted text on this device needs no sign in, but making the set from it does." onDone={() => {
        const job = pending.current; pending.current = null;
        const snap = buildJob.current; buildJob.current = null;
        setNeedSignIn(false); setMsg(null);
        if (job) { setBusyAudio(true); void finishSignIn(door, job).finally(() => setBusyAudio(false)); return; }
        if (snap) { void go(snap); return; }
        setMsg({ tone: "info", text: "Signed in. Now tap the file or recording button again." });
      }} /> : null}
      <Btn label={allowance.pro ? "BUILD IT" : "BUILD IT (USES 1 STUDY BUILD)"} onPress={() => void go()} busy={busy} disabled={!enough || needsPick} />
      <Label>{allowance.text.toUpperCase()}</Label>
      <Body>Identical material you have already built opens instantly and costs nothing.</Body>
    </Screen>
  );
}

import { router } from "expo-router";
import { useRef, useState } from "react";
import { Text } from "react-native";
import { Card } from "../components/Card";
import { DraftEditor } from "../components/DraftEditor";
import { openPaywall } from "../components/Paywall";
import { SignIn } from "../components/SignIn";
import { Body, Btn, Field, H1, Kicker, Label, Note, Screen } from "../components/ui";
import { FREE_COURSES, counterNow } from "../core/counter";
import { SyllabusDraft, draftProblems, draftWarnings, parseSyllabus, syllabusTextLocked } from "../core/syllabus";
import { fromFile, fromPhoto } from "../services/intake";
import { DoorHost, finishSignIn, runDoor } from "../core/doors";
import { useApp } from "../state/AppProvider";
import { C } from "../theme";
import * as Crypto from "expo-crypto";

type Phase = "input" | "parsing" | "review";

/** Syllabus First. Pick or paste, read, confirm every item, then the course exists. Never uses a Study Build. */
export default function Course() {
  const { store, state, now } = useApp();
  const [phase, setPhase] = useState<Phase>("input");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<SyllabusDraft | null>(null);
  /** The exact text this draft was read from. Warnings compare against it, never against whatever the box holds later. */
  const [draftText, setDraftText] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  /** The file job that needed an account. Signing in runs it again with the same file. */
  const pending = useRef<null | (() => Promise<Awaited<ReturnType<typeof fromFile>>>)>(null);
  /** The exact syllabus text waiting for an account, so sign in retries the same job, not whatever the box holds later. */
  const readJob = useRef<null | string>(null);
  const free = !store.isPro();
  /** This month's free courses are used up. The count starts over when a new month begins. */
  const warnings = draft ? draftWarnings(draft, now, draftText) : [];
  const hasCourse = counterNow(state.counter, now).courses >= FREE_COURSES;

  const take = async (r: Awaited<ReturnType<typeof fromFile>>) => {
    if (!r.ok) {
      if (r.needsSignIn) { pending.current = r.retry ?? null; setNeedSignIn(true); setMessage(r.retry ? "Sign in below. FinaleIt will read the same file as soon as you are signed in. Nothing was spent." : "Sign in below, then choose the file again. Nothing was spent."); return; }
      if (!r.cancelled) setMessage(r.message);
      return;
    }
    setMessage(null);
    setText(r.text);
    setSource(r.label);
  };

  const door: DoorHost = {
    isSignedIn: () => store.isSignedIn(),
    needSignIn: (job, notice) => { pending.current = job; setNeedSignIn(true); setMessage(notice); },
    result: r => void take(r),
  };

  const read = async (snapshot?: string) => {
    const jobText = snapshot ?? text;
    setMessage(null);
    if (!(await store.isSignedIn())) { readJob.current = jobText; setNeedSignIn(true); return; }
    setNeedSignIn(false);
    setPhase("parsing");
    const out = await store.parseSyllabusText(jobText);
    if (!out.ok && out.needsSignIn) { readJob.current = jobText; setNeedSignIn(true); setPhase("input"); return; }
    setDraft(out.draft); setDraftText(jobText);
    if (!out.ok) setMessage(out.message);
    else {
      setNotice(out.draft.items.length ? `${out.draft.items.length} items found.${out.dropped ? ` ${out.dropped} unreadable lines were skipped.` : ""}${out.truncated ? " Only the first part of a very long syllabus was read." : ""}` : "The reader found nothing it could use. Add what you know by hand.");
    }
    setPhase("review");
  };

  const byHand = () => { setDraft(parseSyllabus("").draft); setDraftText(""); setNotice(null); setPhase("review"); };

  const save = async () => {
    if (!draft) return;
    const probs = draftProblems(draft);
    setProblems(probs.map(p => p.message));
    if (probs.length) return;
    setSaving(true);
    const out = await store.confirmCourse(draft);
    setSaving(false);
    if (out.ok) { router.replace({ pathname: "/courses/[id]", params: { id: out.course.id } }); return; }
    if (out.reason === "paywall") { openPaywall("course"); return; }
    setProblems(out.problems);
  };

  if (phase === "parsing") {
    return <Screen back={false}><Kicker>READING YOUR SYLLABUS</Kicker><H1>One moment</H1><Body>Finding exam dates, quiz dates, due dates, grading weights, materials, office hours and weekly topics. This uses no Study Build.</Body></Screen>;
  }

  if (phase === "review" && draft) {
    return (
      <Screen backLabel="BACK" >
        <Kicker>CONFIRM YOUR COURSE</Kicker>
        <H1>Check every item</H1>
        <Body>Nothing is saved until you tap Save. Fix anything that is wrong, turn off what you don't want, and add what was missed.</Body>
        {message ? <Note tone="warn" title="COULD NOT READ THE SYLLABUS">{message}</Note> : null}
        {notice ? <Note tone="info">{notice}</Note> : null}
        <Field label="COURSE NAME" value={draft.courseName} onChangeText={t => setDraft({ ...draft, courseName: t })} placeholder="BIO 201 Cell Biology" />
        <DraftEditor items={draft.items} onChange={items => setDraft({ ...draft, items })} newId={() => Crypto.randomUUID()} />
        {warnings.length ? <Note tone="warn" title="CHECK THESE">{warnings.map(x => x.message).join("\n")}</Note> : null}
        {problems.length ? <Note tone="bad" title="FIX THESE FIRST">{problems.join("\n")}</Note> : null}
        {hasCourse && free ? <Note tone="warn">Free includes two courses a month, and you have used them this month. You can finish reading this syllabus now, but saving another course needs FinaleIt Pro, or you can wait for next month.</Note> : null}
        <Btn label="SAVE THIS COURSE" onPress={save} busy={saving} />
        <Text style={{ color: C.green, fontWeight: "900", textAlign: "center", fontSize: 12, letterSpacing: 1 }}>SYLLABUS SETUP NEVER SPENDS A STUDY BUILD</Text>
      </Screen>
    );
  }

  const locked = syllabusTextLocked(source);
  const ready = text.trim().length >= 40;
  return (
    <Screen>
      <Kicker>SYLLABUS FIRST</Kicker>
      <H1>Start with the syllabus</H1>
      <Body>Upload it free. Confirm every date and weight before FinaleIt creates your course.</Body>
      {hasCourse && free ? <Note tone="info">You have used your two free courses this month. They refill when a new month starts. You can read another syllabus, but saving it as a new course needs FinaleIt Pro until then.</Note> : null}
      <Card title="DROP IN YOUR SYLLABUS" accent={C.yellow}>
        <Btn label="PDF OR POWERPOINT (NEEDS SIGN IN)" onPress={() => void runDoor(door, true, () => fromFile("remote"))} />
        <Btn kind="ghost" label="TEXT FILE, WORD FILE OR SCREENSHOT" onPress={() => void runDoor(door, false, () => fromFile("local"))} />
        <Btn kind="violet" label="TAKE A PHOTO" onPress={async () => take(await fromPhoto("camera"))} />
        <Btn kind="ghost" label="PHOTOS FROM YOUR LIBRARY" onPress={async () => take(await fromPhoto("library"))} />
        <Body>Text files, Word files and photos are read on your device. A PDF or PowerPoint (.pptx) file is sent to FinaleIt's server for temporary processing. Reading a syllabus never uses a Study Build. Using Google Slides? Export it as a PDF or PPTX first.</Body>
      </Card>
      {message ? <Note tone="warn">{message}</Note> : null}
      <Card title="OR PASTE THE TEXT">
        <Field multiline value={text} editable={!locked} onChangeText={t => { if (!locked) setText(t); }} placeholder="Paste the syllabus text here" style={[{ minHeight: 150 }, locked && { opacity: 0.8 }]} />
        {source ? <Label>{`LOADED: ${source.toUpperCase()} (VIEW ONLY)`}</Label> : null}
        {locked ? <Body>This is your professor's document, so it can't be edited here. Choose another file to replace it, or remove it to paste your own text.</Body> : null}
        {locked ? <Btn kind="ghost" small label="REMOVE THIS FILE, PASTE INSTEAD" onPress={() => { setText(""); setSource(""); }} /> : null}
        <Btn label="READ MY SYLLABUS" onPress={() => void read()} disabled={!ready} />
        {!ready && text.length > 0 ? <Body>That looks short. Paste the whole syllabus for the best result.</Body> : null}
      </Card>
      <Note tone="info" title="WHERE YOUR SYLLABUS GOES">The text of your syllabus is sent to FinaleIt's AI service to find the dates and weights. Reading a syllabus creates no Study Build request record. FinaleIt keeps a durable server request record for 7 days when you generate a Study Build. Monthly usage counts are stored separately. A PDF or PowerPoint file is uploaded temporarily for that one job and FinaleIt attempts to delete the uploads after processing. Failed or abandoned uploads can remain until cleanup.</Note>
      {needSignIn ? <SignIn why="FinaleIt's AI reads your syllabus on its server, and the server has to know whose allowance it is, so it needs your account first. Reading a syllabus still never uses a Study Build." onDone={() => {
        const job = pending.current; pending.current = null;
        const snap = readJob.current; readJob.current = null;
        setNeedSignIn(false);
        if (job) { setMessage(null); void finishSignIn(door, job); return; }
        if (snap !== null) { setMessage(null); void read(snap); return; }
        setMessage("Signed in. Now choose your syllabus file again.");
      }} /> : null}
      <Btn kind="ghost" label="ADD THE DATES BY HAND INSTEAD (NO SIGN IN)" onPress={byHand} />
    </Screen>
  );
}

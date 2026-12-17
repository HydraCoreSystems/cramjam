import { router } from "expo-router";
import { Alert, Linking, Platform, Switch, Text, View } from "react-native";
import Constants from "expo-constants";
import { SignIn } from "../components/SignIn";
import { accountProvider } from "../services/account";
import { Body, Btn, Chip, H1, Kicker, Label, Note, Row, Screen } from "../components/ui";
import { PRIVACY_URL, SUPPORT_URL, termsUrl } from "../core/links";
import { allowanceView } from "../core/selectors";
import { restoreEverything } from "../core/restore";
import { iapAvailable, restore, storeName } from "../services/iap";
import { pickDeckText } from "../services/intake";
import { shareBackupFile } from "../services/share";
import { useApp } from "../state/AppProvider";
import { C } from "../theme";
import brand from "../core/brand.json";

export default function Settings() {
  const { store, state, now } = useApp();
  const a = allowanceView(state, now);
  const confirmDelete = () =>
    Alert.alert("Delete everything on this device?", "Your classes, study sets, cards, answers, mistakes, plans and sign in are removed from this device. Your purchases and your free allowance counts stay, so deleting can't lose what you paid for or reset what was used this month.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete everything", style: "destructive", onPress: async () => { await store.deleteEverything(); router.replace("/"); } },
    ]);
  const confirmDeleteAccount = () =>
    Alert.alert("Delete your account?", "This deletes your FinaleIt account on our server and everything on this device: classes, study sets, cards, answers, mistakes and plans. It can't be undone. Purchases are held by " + storeName() + ", not by FinaleIt, so manage or cancel a subscription there.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete my account", style: "destructive", onPress: async () => {
        const r = await store.deleteAccount();
        if (r.ok) router.replace("/"); else Alert.alert("Account not deleted", r.message);
      } },
    ]);
  const doRestore = async () => {
    const r = await restoreEverything(store, restore, Platform.OS, storeName());
    Alert.alert("Restore finished", r.message);
  };
  return (
    <Screen>
      <Kicker>SETTINGS</Kicker>
      <H1>Settings</H1>

      <Label>YOUR PLAN</Label>
      <Body color={C.white}>{a.text}</Body>
      <Row wrap>
        {!a.pro && state.user ? <Btn small label="SEE PRO" onPress={() => router.push({ pathname: "/paywall", params: { reason: "build" } })} /> : null}
        {iapAvailable() ? <Btn small kind="ghost" label="RESTORE PURCHASES" onPress={doRestore} /> : null}
      </Row>
      {!a.pro && !state.user ? <Body>Sign in below to see the Pro plans. FinaleIt shows a plan to the account that owns it.</Body> : null}

      <Label>{"SIGN IN WITH " + accountProvider().toUpperCase()}</Label>
      {state.user ? (
        <Row><Body color={C.white}>Signed in.</Body><Btn small kind="ghost" label="SIGN OUT" onPress={() => void store.signOut()} /></Row>
      ) : <SignIn onDone={() => undefined} />}

      <Label>REMINDERS</Label>
      <Row>
        <View style={{ flex: 1 }}><Text style={{ color: C.white, fontWeight: "800" }}>Daily five warm up</Text><Text style={{ color: C.lavender }}>Five questions from your own decks</Text></View>
        <Switch value={state.settings.warmupEnabled} onValueChange={v => store.setSettings({ warmupEnabled: v })} trackColor={{ true: C.green, false: C.dim }} />
      </Row>
      {state.settings.warmupEnabled ? <Row wrap>{[8, 12, 18, 21].map(h => <Chip key={h} label={`${h > 12 ? h - 12 : h}${h >= 12 ? " PM" : " AM"}`} selected={state.settings.warmupHour === h} onPress={() => store.setSettings({ warmupHour: h })} />)}</Row> : null}
      <Body>Exam, quiz and due date reminders are set from your syllabus. All reminders are local notifications on this device. There is no push server.</Body>

      <Label>PRIVACY</Label>
      <Note tone="info">Your material is sent to FinaleIt's AI service only to make your study material, find your syllabus dates, or answer a tutor or Teach Back request. Files you pick for reading (PDFs and PowerPoint decks) and audio you record or pick for transcription are sent to FinaleIt's server for that one job. FinaleIt keeps a durable server request record with the generated study set for 7 days and a separate content cache for up to 30 minutes. Monthly usage counts are stored separately. Files and audio are uploaded temporarily for that one job and FinaleIt attempts to delete the uploads after processing. Failed or abandoned uploads can remain until cleanup. Purchases run through {Platform.OS === "android" ? "Google Play" : "Apple"}. There are no advertising trackers and your data is never sold. Everything you build is stored on this device.</Note>
      <Row wrap>
        <Btn small kind="ghost" label="PRIVACY POLICY" onPress={() => void Linking.openURL(PRIVACY_URL)} />
        {termsUrl(Platform.OS) ? <Btn small kind="ghost" label="TERMS" onPress={() => void Linking.openURL(termsUrl(Platform.OS)!)} /> : null}
        <Btn small kind="ghost" label="SUPPORT" onPress={() => void Linking.openURL(SUPPORT_URL)} />
      </Row>

      <Label>BACKUP</Label>
      <Body>Save everything you made on this phone to one file: classes, study sets, practice and mock history. It never includes allowances, purchases or your sign in. Importing a file adds what is missing and never replaces or removes what is already here.</Body>
      <Row wrap>
        <Btn small kind="ghost" label="SAVE A BACKUP" onPress={() => Alert.alert("Include your source notes?", "Source notes are the material you pasted or uploaded. They make the file bigger and are needed to restore the Source box on each set.", [
          { text: "Without notes", onPress: () => void store.exportBackupFile(false).then(shareBackupFile).then(ok => { if (!ok) Alert.alert("Backup", "This phone cannot open the share sheet, so the backup file was not saved anywhere. Nothing changed."); }).catch(() => Alert.alert("Backup", "FinaleIt could not make or share the backup file, so it was not saved anywhere. Nothing changed.")) },
          { text: "With notes", onPress: () => void store.exportBackupFile(true).then(shareBackupFile).then(ok => { if (!ok) Alert.alert("Backup", "This phone cannot open the share sheet, so the backup file was not saved anywhere. Nothing changed."); }).catch(() => Alert.alert("Backup", "FinaleIt could not make or share the backup file, so it was not saved anywhere. Nothing changed.")) },
          { text: "Cancel", style: "cancel" },
        ])} />
        <Btn small kind="ghost" label="IMPORT A BACKUP" onPress={async () => {
          const f = await pickDeckText();
          if (!f.ok) { if (!f.cancelled) Alert.alert("Import", "That file could not be opened."); return; }
          const r = await store.importBackupFile(f.text);
          Alert.alert(r.ok ? "Backup imported" : "Nothing was imported", r.ok ? `Added ${r.added.courses} class${r.added.courses === 1 ? "" : "es"} and ${r.added.builds} study set${r.added.builds === 1 ? "" : "s"}. Nothing already on this phone was changed.` : r.message);
        }} />
      </Row>

      <Label>HOW FINALEIT WORKS</Label>
      <Row wrap>
        <Btn small kind="ghost" label="REPLAY THE TOUR" onPress={() => router.push("/welcome")} />
        <Btn small kind="ghost" label="ANSWERS TO COMMON QUESTIONS" onPress={() => router.push("/help")} />
      </Row>

      {state.user ? (
        <>
          <Label>DELETE ACCOUNT</Label>
          <Body>Deletes your FinaleIt account on our server and wipes everything on this device.</Body>
          <Btn kind="danger" label="DELETE MY ACCOUNT" onPress={confirmDeleteAccount} />
        </>
      ) : null}
      <Label>DELETE EVERYTHING</Label>
      <Body>Wipes your classes, study sets, cards, answers and sign in from this device.</Body>
      <Btn kind="danger" label="DELETE EVERYTHING ON THIS DEVICE" onPress={confirmDelete} />
      <Body>{`${brand.name} ${Constants.expoConfig?.version ?? ""}`}</Body>
    </Screen>
  );
}

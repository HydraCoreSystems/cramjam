import { AudioQuality, IOSOutputFormat, RecordingOptions, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { Body, Btn, Label } from "./ui";
import { RECORD_STOP_MINUTES } from "../core/limits";

/**
 * Speech sized recording: mono AAC at 16 kHz and 32 kbps is about 11 MB at the 45 minute stop, well under the
 * 25 MB limit for one transcription (a stereo 128 kbps recording would pass 40 MB in the same time).
 */
export const LECTURE_RECORDING: RecordingOptions = {
  extension: ".m4a",
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  android: { outputFormat: "mpeg4", audioEncoder: "aac" },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM, linearPCMBitDepth: 16, linearPCMIsBigEndian: false, linearPCMIsFloat: false },
  web: { mimeType: "audio/webm", bitsPerSecond: 32000 },
};

export interface FinishedRecording { uri: string; seconds: number }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Record a lecture in the app. Only mounted inside the Study Build intake screen. Stops itself at 45 minutes. */
export function LectureRecorder({ onDone, onProblem, beforeStart }: { onDone: (r: FinishedRecording) => void; onProblem: (message: string) => void; /** Return false to stop before the microphone opens, for example when the account is needed first. */ beforeStart?: () => Promise<boolean> }) {
  const recorder = useAudioRecorder(LECTURE_RECORDING);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const stopping = useRef(false);

  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    const secs = recorder.getStatus().durationMillis / 1000;
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      const uri = recorder.uri;
      setRecording(false);
      if (!uri || secs < 1) onProblem("Nothing was recorded. Try again, and check that the microphone is not covered.");
      else onDone({ uri, seconds: secs });
    } catch {
      setRecording(false);
      onProblem("The recording could not be saved. Nothing was spent. Try again.");
    } finally {
      stopping.current = false;
    }
  };

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => {
      const s = recorder.getStatus().durationMillis / 1000;
      setSeconds(s);
      if (s >= RECORD_STOP_MINUTES * 60) void stop();
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const start = async () => {
    if (beforeStart && !(await beforeStart())) return;
    const perm = (await getRecordingPermissionsAsync()).granted ? { granted: true } : await requestRecordingPermissionsAsync();
    if (!perm.granted) { onProblem("Microphone access is off. You can turn it on in Settings, or pick an audio file you already have."); return; }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setSeconds(0);
      setRecording(true);
    } catch {
      onProblem("The microphone could not start. Nothing was spent. Try again.");
    }
  };

  return recording ? (
    <>
      <Label>{`RECORDING ${clock(seconds)} OF ${RECORD_STOP_MINUTES}:00`}</Label>
      <Btn kind="danger" label="STOP AND TRANSCRIBE" onPress={() => void stop()} />
    </>
  ) : (
    <>
      <Btn kind="violet" label="RECORD A LECTURE" onPress={() => void start()} />
      <Body>Recording stops by itself at {RECORD_STOP_MINUTES} minutes. For a longer class, record it in parts. The text from each part gathers in your draft below.</Body>
    </>
  );
}

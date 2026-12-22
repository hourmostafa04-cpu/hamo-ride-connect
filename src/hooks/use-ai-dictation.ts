/** Field-scoped voice dictation with real WAV capture and cancellable async results. */
import { useCallback, useEffect, useRef, useState } from "react";
import { startRecording, micErrorMessage, type RecorderHandle } from "@/lib/audio-recorder";
import { transcribeVoiceNote } from "@/lib/transcribe.functions";
import { fixDarijaWords } from "@/lib/darija-fix";
import { digitizeSpokenNumbers } from "@/lib/darija-digits";
import { claimVoiceInput, createVoiceSession } from "@/lib/voice-session";

export type VoiceMode =
  "general" | "phone" | "city" | "cargo" | "name" | "price" | "weight" | "message";

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read_failed"));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(blob);
  });
}

/** Send a recorded clip to the AI transcription endpoint. Never throws. */
export async function transcribeBlob(blob: Blob, mode: VoiceMode = "general") {
  try {
    const audioBase64 = await blobToBase64(blob);
    const res = await transcribeVoiceNote({
      data: { audioBase64, mimeType: blob.type || "audio/wav", mode },
    });
    const raw = (res?.text ?? "").trim();
    if (!raw) {
      const reason = res?.error;
      return {
        text: "",
        raw: "",
        error:
          reason === "missing_key"
            ? "خدمة تحويل الصوت ما مفعلاش دابا — تقدر تكتب بيدك"
            : reason === "gateway"
              ? "خدمة الصوت ما جاوباتش — تحقق من الاتصال وعاود"
              : "ما فهمناش التسجيل — عاود سجل بصوت واضح",
      };
    }
    // Keep exact names, phone digits and decimal amounts for field-specific validation.
    // Message transcripts must not be rewritten into a transport order.
    const text =
      mode === "city" || mode === "cargo"
        ? fixDarijaWords(raw)
        : mode === "general"
          ? digitizeSpokenNumbers(fixDarijaWords(raw))
          : raw;
    return { text, raw, error: undefined };
  } catch {
    return { text: "", raw: "", error: "ما قدرناش نعالجو التسجيل — عاود المحاولة" };
  }
}

export type DictationState = "idle" | "starting" | "listening" | "processing";

export function useAiDictation(opts: {
  onText: (text: string, raw: string) => void | Promise<void>;
  onError?: (message: string) => void;
  silenceMs?: number;
  mode?: VoiceMode | (() => VoiceMode);
}) {
  const { onText, onError, silenceMs = 2000, mode = "general" } = opts;
  const [state, setState] = useState<DictationState>("idle");
  const [level, setLevel] = useState(0);
  const [settling, setSettling] = useState(false);
  const handleRef = useRef<RecorderHandle | null>(null);
  const activeRef = useRef(false);
  const sessionRef = useRef(createVoiceSession());
  const tokenRef = useRef(0);
  const modeRef = useRef<VoiceMode>("general");
  const releaseRef = useRef<(() => void) | null>(null);
  const cbRef = useRef({ onText, onError, mode });
  cbRef.current = { onText, onError, mode };

  const cancel = useCallback(() => {
    sessionRef.current.invalidate();
    activeRef.current = false;
    handleRef.current?.cancel();
    handleRef.current = null;
    releaseRef.current?.();
    releaseRef.current = null;
    setState("idle");
    setLevel(0);
    setSettling(false);
  }, []);

  const finish = useCallback(async () => {
    const handle = handleRef.current;
    if (!handle || !activeRef.current) return;
    const token = tokenRef.current;
    const fieldMode = modeRef.current;
    handleRef.current = null;
    setSettling(false);
    setLevel(0);
    setState("processing");
    try {
      const blob = await handle.stop();
      if (!sessionRef.current.isCurrent(token)) return;
      if (!blob) {
        cbRef.current.onError?.("ما سمعنا والو — عاود سجل قريب من الميكرو");
        return;
      }
      const { text, raw, error } = await transcribeBlob(blob, fieldMode);
      if (!sessionRef.current.isCurrent(token)) return;
      if (text) await cbRef.current.onText(text, raw || text);
      else if (error) cbRef.current.onError?.(error);
    } catch {
      if (sessionRef.current.isCurrent(token))
        cbRef.current.onError?.("تعذر تسجيل الصوت — عاود المحاولة");
    } finally {
      if (sessionRef.current.isCurrent(token)) {
        activeRef.current = false;
        releaseRef.current?.();
        releaseRef.current = null;
        setState("idle");
      }
    }
  }, []);

  const start = useCallback(async () => {
    if (activeRef.current) return;
    activeRef.current = true;
    const token = sessionRef.current.begin();
    tokenRef.current = token;
    const currentMode = cbRef.current.mode;
    modeRef.current = typeof currentMode === "function" ? currentMode() : currentMode;
    releaseRef.current = claimVoiceInput(cancel);
    setSettling(false);
    setState("starting");
    try {
      const handle = await startRecording({
        silenceMs,
        onLevel: (v) => {
          if (sessionRef.current.isCurrent(token)) setLevel(v);
        },
        onSpeech: () => {
          if (sessionRef.current.isCurrent(token)) setSettling(false);
        },
        onSilence: () => {
          if (!sessionRef.current.isCurrent(token)) return;
          setSettling(true);
          void finish();
        },
      });
      if (!sessionRef.current.isCurrent(token)) {
        handle.cancel();
        return;
      }
      handleRef.current = handle;
      setState("listening");
    } catch (e) {
      if (!sessionRef.current.isCurrent(token)) return;
      cancel();
      cbRef.current.onError?.(micErrorMessage(e));
    }
  }, [cancel, finish, silenceMs]);

  const stop = useCallback(() => void finish(), [finish]);
  const toggle = useCallback(() => {
    if (state === "listening") stop();
    else if (state === "idle") void start();
    else cancel();
  }, [state, stop, start, cancel]);

  useEffect(
    () => () => {
      sessionRef.current.invalidate();
      activeRef.current = false;
      handleRef.current?.cancel();
      handleRef.current = null;
      releaseRef.current?.();
      releaseRef.current = null;
    },
    [],
  );

  return { state, level, settling, start, stop, cancel, toggle } as const;
}

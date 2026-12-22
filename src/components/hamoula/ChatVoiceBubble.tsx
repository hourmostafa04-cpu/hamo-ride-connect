import { useEffect, useState } from "react";
import { VoiceNotePlayer } from "@/components/hamoula/Voice";
import { useAppLanguage } from "@/lib/app-language";
import { voiceUrl, type ChatVoice } from "@/lib/hamoula-chat";

/** Voice message inside a chat bubble: resolves the stored audio then plays it. */
export function ChatVoiceBubble({ voice }: { voice: ChatVoice }) {
  const fr = useAppLanguage() === "fr";
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setUrl(null);
    setFailed(false);
    void voiceUrl(voice.path)
      .then((u) => {
        if (alive) {
          setUrl(u);
          setFailed(!u);
        }
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [voice.path]);

  if (!url)
    return (
      <p className="text-sm">
        {failed
          ? fr
            ? "Audio indisponible"
            : "التسجيل الصوتي غير متاح"
          : fr
            ? "Chargement audio…"
            : "كنحمّلو التسجيل الصوتي…"}
      </p>
    );

  return (
    <VoiceNotePlayer duration={voice.duration} transcript={voice.transcript ?? ""} audioUrl={url} />
  );
}

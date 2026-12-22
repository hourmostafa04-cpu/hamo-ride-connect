import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Mic, Send } from "lucide-react";
import { PhoneFrame, AppHeader, StickyActions } from "@/components/hamoula/PhoneFrame";
import { VoiceRecorderSheet } from "@/components/hamoula/Voice";
import { ChatVoiceBubble } from "@/components/hamoula/ChatVoiceBubble";
import { useHamoula, phoneKey } from "@/lib/hamoula-store";
import {
  fetchMessages,
  markRead,
  sendMessage,
  subscribeMessages,
  uploadVoice,
  type ChatMessage,
} from "@/lib/hamoula-chat";
import { useAppLanguage } from "@/lib/app-language";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
      { title: "المحادثة | مول طرانسبور" },
      {
        name: "description",
        content: "محادثة خاصة بين صاحب البضاعة وصاحب الشاحنة: رسائل نصية وصوتية محفوظة ومباشرة.",
      },
      { property: "og:title", content: "المحادثة | مول طرانسبور" },
      { property: "og:description", content: "رسائل نصية وصوتية بين صاحب الطلب والسائق." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    load: typeof search["load"] === "string" ? search["load"] : "",
  }),
  component: ChatPage,
});

function timeText(ts: number) {
  return new Intl.DateTimeFormat("ar-MA", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

function ChatPage() {
  const lang = useAppLanguage();
  const fr = lang === "fr";
  const { load: loadId } = Route.useSearch();
  const { account, loads, bids, ready } = useHamoula();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [serverAllowed, setServerAllowed] = useState<boolean | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const myPhone = phoneKey(account?.phone ?? "");
  const accountPhone = account?.phone ?? "";
  const load = useMemo(() => loads.find((l) => l.id === loadId) ?? null, [loads, loadId]);
  const acceptedBid = useMemo(
    () => bids.find((b) => b.loadId === loadId && b.status === "accepted") ?? null,
    [bids, loadId],
  );

  const shipperPhone = phoneKey(load?.shipperPhone ?? "");
  const driverPhone = phoneKey(acceptedBid?.driverPhone ?? "");
  const driverKey = `d-${myPhone}`;

  // Only the shipper who owns the request and the driver who won it may open it.
  const isShipper = Boolean(myPhone) && account?.role === "shipper" && shipperPhone === myPhone;
  const isDriver =
    Boolean(myPhone) && account?.role === "driver" && acceptedBid?.driverId === driverKey;
  // The local board can be a few seconds behind after a bid is accepted on
  // the other device. Ask the database for authoritative chat access so the
  // accepted driver is not incorrectly blocked while local state catches up.
  // Re-check every 3s until the database confirms (the accept may land a moment
  // after the driver opens the chat, or the auth session may still be restoring).
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    if (!loadId || !accountPhone) {
      setServerAllowed(false);
      return () => {
        cancelled = true;
      };
    }
    setServerAllowed(null);
    let attempts = 0;
    const check = async () => {
      attempts += 1;
      let ok = false;
      try {
        const { data: s } = await supabase.auth.getSession();
        if (s.session) {
          const { data, error } = await supabase.rpc("can_access_chat_load", { _load_id: loadId });
          ok = !error && data === true;
        }
      } catch {
        ok = false;
      }
      if (cancelled) return;
      if (ok) {
        setServerAllowed(true);
        return;
      }
      // Keep "checking" for the first few tries instead of flashing "not allowed".
      setServerAllowed((prev) => (prev === true ? true : attempts >= 3 ? false : null));
      if (attempts < 40) timer = window.setTimeout(() => void check(), 3000);
    };
    void check();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [accountPhone, loadId]);

  const allowed = Boolean(loadId) && (isShipper || isDriver || serverAllowed === true);
  const checkingAccess =
    Boolean(loadId && account) && serverAllowed === null && !isShipper && !isDriver;

  const counterpart = isShipper
    ? (acceptedBid?.driver ?? (fr ? "Chauffeur" : "السائق"))
    : (load?.shipper ?? (fr ? "Client" : "صاحب البضاعة"));

  useEffect(() => {
    if (!allowed || !loadId) return;
    let alive = true;
    void fetchMessages(loadId)
      .then((m) => {
        if (!alive) return;
        setMessages(m);
        markRead(loadId);
      })
      .catch(() =>
        toast.error(fr ? "Impossible de charger les messages" : "ما قدرناش نجيبو الرسائل"),
      );
    const off = subscribeMessages(loadId, (m) => {
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      markRead(loadId);
    });
    // احتياط إلا التحديث المباشر تعطّل: نجيبو الرسائل الجديدة كل 5 ثواني.
    const poll = window.setInterval(() => {
      void fetchMessages(loadId)
        .then((m) => {
          if (!alive) return;
          setMessages((prev) => (m.length === prev.length ? prev : m));
        })
        .catch(() => {});
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(poll);
      off();
    };
  }, [allowed, loadId, fr]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  const push = useCallback(
    async (body: string, voice: { path: string; duration: number; transcript?: string } | null) => {
      if (!loadId || !account) return false;
      setSending(true);
      try {
        await sendMessage({ loadId, body, voice });

        markRead(loadId);
        return true;
      } catch {
        toast.error(fr ? "Message non envoyé" : "ما تبعتاتش الرسالة — عاود المحاولة");
        return false;
      } finally {
        setSending(false);
      }
    },
    [account, driverPhone, loadId, myPhone, shipperPhone],
  );

  const submit = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (await push(body, null)) setText((value) => (value.trim() === body ? "" : value));
  };

  if (!ready || checkingAccess) {
    return (
      <PhoneFrame>
        <AppHeader title={fr ? "Chat" : "المحادثة"} showBack />
        <main className="flex-1 p-5" />
      </PhoneFrame>
    );
  }

  if (!allowed) {
    return (
      <PhoneFrame>
        <AppHeader title={fr ? "Chat" : "المحادثة"} showBack />
        <main className="flex-1 p-5">
          <p className="rounded-2xl border-2 border-destructive/40 bg-destructive/10 p-4 text-center text-sm font-extrabold text-destructive">
            {fr
              ? "Ce chat ne vous appartient pas."
              : "هاد المحادثة ماشي ديالك — كتقدر تفتح غير المحادثات ديال الطلبات ديالك."}
          </p>
        </main>
      </PhoneFrame>
    );
  }

  return (
    <PhoneFrame>
      <AppHeader
        title={`${fr ? "Chat" : "محادثة"} · ${counterpart}`}
        subtitle={`${load?.pickup} ← ${load?.destination}`}
        showBack
      />
      <main className="flex-1 space-y-3 p-5">
        {messages.length === 0 && (
          <p className="rounded-2xl border-2 border-border bg-card p-4 text-center text-sm font-bold text-muted-foreground">
            {fr
              ? "Aucun message — démarrez la conversation maintenant."
              : "ما كاين حتى رسالة — بدا المحادثة دابا."}
          </p>
        )}
        {messages.map((m) => {
          const mine = m.senderPhone === myPhone;
          return (
            <div key={m.id} className={`flex ${mine ? "justify-start" : "justify-end"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-3 py-2 ${
                  mine ? "bg-primary text-primary-foreground" : "border-2 border-border bg-card"
                }`}
              >
                {!mine && (
                  <p className="mb-1 text-[11px] font-extrabold text-muted-foreground">
                    {m.senderName || counterpart}
                  </p>
                )}
                {m.voice ? (
                  <ChatVoiceBubble voice={m.voice} />
                ) : (
                  <p className="whitespace-pre-wrap text-sm font-bold leading-relaxed">{m.body}</p>
                )}
                <p
                  className={`mt-1 text-[11px] font-bold ${mine ? "opacity-80" : "text-muted-foreground"}`}
                >
                  {timeText(m.createdAt)}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />

        <StickyActions>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRecording(true)}
              aria-label={fr ? "Message vocal" : "رسالة صوتية"}
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-secondary text-primary active:scale-95"
            >
              <Mic className="size-6" />
            </button>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submit();
              }}
              placeholder={fr ? "Écrire un message…" : "كتب رسالة…"}
              className="min-h-12 flex-1 rounded-2xl border-2 border-border bg-card px-3 text-base font-bold outline-none focus:border-primary"
            />
            <button
              type="button"
              onClick={() => void submit()}
              disabled={sending || !text.trim()}
              aria-label={fr ? "Envoyer" : "إرسال"}
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground disabled:opacity-40 active:scale-95"
            >
              <Send className="size-6" />
            </button>
          </div>
        </StickyActions>
      </main>

      <VoiceRecorderSheet
        open={recording}
        onClose={() => setRecording(false)}
        title={fr ? "Message vocal" : "رسالة صوتية"}
        hint={fr ? "Parlez, vérifiez puis envoyez" : "قول رسالتك وراجع التسجيل قبل الإرسال"}
        onSend={async (note) => {
          if (!note.audioUrl || !loadId) {
            toast.error(fr ? "Aucun enregistrement" : "ما كاين حتى تسجيل");
            return false;
          }
          try {
            const blob = await (await fetch(note.audioUrl)).blob();
            const path = await uploadVoice(loadId, blob);
            const ok = await push("", {
              path,
              duration: note.duration,
              ...(note.transcript ? { transcript: note.transcript } : {}),
            });
            if (ok) setRecording(false);
            return ok;
          } catch {
            toast.error(fr ? "Message vocal non envoyé" : "ما تبعتاتش الرسالة الصوتية");
            return false;
          }
        }}
      />
    </PhoneFrame>
  );
}

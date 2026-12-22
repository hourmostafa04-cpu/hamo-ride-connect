import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { playSfx } from "@/lib/sfx";
import {
  MapPin,
  Navigation,
  Mic,
  Package,
  Boxes,
  Building2,
  Carrot,
  Sofa,
  Check,
  Banknote,
  RefreshCw,
  Route as RouteIcon,
  Save,
  SlidersHorizontal,
  Truck,
  Volume2,
  Weight,
  X,
} from "lucide-react";
import { PhoneFrame, AppHeader, LiveBadge } from "@/components/hamoula/PhoneFrame";
import { ResumeWhereYouLeft } from "@/components/hamoula/ResumeWhereYouLeft";
import {
  VoiceBanner,
  VoiceNotePlayer,
  VoiceRecorderSheet,
  speak,
  stopSpeaking,
} from "@/components/hamoula/Voice";
import { Button } from "@/components/ui/button";
import { findTruck, capacityKg } from "@/lib/hamoula-data";
import { spokenPriceMad } from "@/lib/voice-field-values";
import { useHamoula, type Load } from "@/lib/hamoula-store";
import { GpsChip } from "@/components/hamoula/GpsChip";
import { ContactActions } from "@/components/hamoula/ContactActions";
import { distanceKm, roadDistanceKm, type LatLng } from "@/lib/hamoula-geo";
import { distanceFilters, distanceLabel, kmText } from "@/lib/hamoula-location";
import { HUB_CHIPS } from "@/lib/hamoula-cities";
import { useAppLanguage } from "@/lib/app-language";

const AVAIL_KEY = "hamoula-driver-available";
const CITY_KEY = "hamoula-driver-city";
const PREFS_KEY = "hamoula-driver-preferences";

const cargoChips = [
  { id: "", label: "الكل", fr: "Tout", icon: Boxes },
  { id: "أثاث", label: "أثاث", fr: "Meubles", icon: Sofa },
  { id: "مواد بناء", label: "مواد بناء", fr: "Matériaux", icon: Building2 },
  { id: "خضر", label: "خضر", fr: "Légumes", icon: Carrot },
  { id: "قطع غيار", label: "قطع غيار", fr: "Pièces détachées", icon: Truck },
  { id: "بضاعة", label: "بضاعة", fr: "Marchandise", icon: Package },
];
export function DriverDashboard() {
  const fr = useAppLanguage() === "fr";
  const t = (ar: string, french: string) => (fr ? french : ar);
  const {
    loads,
    myBids,
    addBid,
    myBidFor,
    updateRequest,
    myLocation,
    geoStatus,
    requestLocation,
    refreshBoard,
    boardLoading,
    boardError,
    profile,
    account,
    updateAccount,
  } = useHamoula();
  const [filter, setFilter] = useState<string>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [available, setAvailable] = useState(true);
  const [city, setCity] = useState<string>("");
  const [cargoQuery, setCargoQuery] = useState("");
  const [preferencesSaved, setPreferencesSaved] = useState(false);

  useEffect(() => {
    // The account's stored availability wins; the local key is only a fallback.
    setAvailable(account?.available ?? localStorage.getItem(AVAIL_KEY) !== "0");
    const savedCity = localStorage.getItem(CITY_KEY) ?? "";
    setCity(savedCity);
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as {
        distance?: string;
        cargo?: string;
      };
      if (saved.distance) setFilter(saved.distance);
      if (typeof saved.cargo === "string") {
        setCargoQuery(
          cargoChips.find((c) => c.id === saved.cargo || c.fr === saved.cargo)?.id ?? saved.cargo,
        );
      }
    } catch {
      // Ignore old or incomplete saved preferences.
    }
  }, []);

  // Start (and keep) the GPS watch so the list re-sorts whenever the position changes.
  useEffect(() => {
    if (geoStatus === "idle") requestLocation();
  }, [geoStatus, requestLocation]);

  const cityPoint = useMemo(() => HUB_CHIPS.find((c) => c.label === city)?.point ?? null, [city]);
  const base: LatLng | null = cityPoint ?? myLocation;

  // Re-sorts automatically on every new GPS fix; falls back to a stable
  // newest-first order when no location is available.
  /** Max payload of the signed-in driver's truck, in kg (null when unknown). */
  const myMaxKg = capacityKg(account?.truckTons);

  /** بيانات ناقصة: طلب قديم بثمن 0 أو بلا مدن — ما كيتعرضش كطلب عادي. */
  const isIncomplete = (l: Load) => !l.pickup?.trim() || !l.destination?.trim() || !(l.price > 0);

  const openLoads = useMemo(() => loads.filter((l) => l.status === "open"), [loads]);
  const incompleteCount = useMemo(() => openLoads.filter(isIncomplete).length, [openLoads]);

  const withDistance = useMemo(() => {
    const open = openLoads.filter((l) => !isIncomplete(l));
    return open
      .map((l) => {
        const loadKg = capacityKg(l.capacity);
        // Unsuitable only when we know both weights and the cargo is heavier.
        const fits = myMaxKg === null || loadKg === null ? true : loadKg <= myMaxKg;
        return { load: l, km: base ? distanceKm(base, l.pickupPoint) : null, fits };
      })
      .sort((a, b) => {
        // Suitable loads first, then nearest, then newest (stable without GPS).
        if (a.fits !== b.fits) return a.fits ? -1 : 1;
        if (a.km === null || b.km === null) return b.load.createdAt - a.load.createdAt;
        return a.km - b.km || b.load.createdAt - a.load.createdAt;
      });
  }, [openLoads, base?.lat, base?.lng, myMaxKg]);
  const max = distanceFilters.find((f) => f.id === filter)?.max ?? Infinity;
  const q = cargoQuery.trim();
  const selectedCargo = cargoChips.find((c) => c.id === q);
  const visible = withDistance.filter(
    (x) =>
      x.fits &&
      (x.km === null || x.km <= max) &&
      (q === "" ||
        [q, selectedCargo?.fr].some(
          (term) =>
            term &&
            `${x.load.cargo} ${x.load.pickup} ${x.load.destination}`
              .toLocaleLowerCase()
              .includes(term.toLocaleLowerCase()),
        )),
  );
  const myOpenBids = myBids.length;

  return (
    <div className="mol-brand">
      <PhoneFrame>
        <AppHeader
          title={t("لوحة صاحب الشاحنة", "Tableau chauffeur")}
          subtitle={profile.name}
          showBack
          backTo="/"
        >
          <GpsChip />
        </AppHeader>
        <ResumeWhereYouLeft />
        <div className="flex-1 space-y-4 px-5 py-5">
          <section className="space-y-5 rounded-3xl border-2 border-border bg-card p-4 shadow-soft">
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl bg-secondary px-4 py-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <Truck className="size-7" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold">
                  {t("طلبات مناسبة للشاحنة ديالك", "Demandes adaptées à votre camion")}
                </p>
                <p className="truncate text-xs font-bold text-muted-foreground">
                  {account?.truckType ||
                    account?.truckTons ||
                    t("الشاحنة المسجلة فالحساب", "Camion enregistré")}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !available;
                setAvailable(next);
                setPreferencesSaved(false);
                playSfx("tap");
              }}
              className={`flex min-h-16 w-full items-center justify-between rounded-2xl border-2 px-4 py-3 text-lg font-extrabold ${
                available
                  ? "border-primary bg-primary-soft text-accent-foreground"
                  : "border-border bg-secondary text-muted-foreground"
              }`}
            >
              <span>
                {available
                  ? t("متاح للعمل 🟢", "Disponible 🟢")
                  : t("غير متاح 🔴", "Indisponible 🔴")}
              </span>
              <span
                className={`flex h-7 w-12 items-center rounded-full p-1 transition-colors ${
                  available ? "justify-end bg-primary" : "justify-start bg-muted-foreground/40"
                }`}
              >
                <span className="size-5 rounded-full bg-card" />
              </span>
            </button>

            <div>
              <div className="mb-2 flex items-center gap-2 text-base font-extrabold">
                <MapPin className="size-5 text-primary" />
                {t("المدينة ديالك دابا", "Votre ville actuelle")}
              </div>
              <div className="scroll-row -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                <CityChip
                  label={t("موقعي (GPS)", "Ma position (GPS)")}
                  active={city === ""}
                  onClick={() => {
                    setCity("");
                    setPreferencesSaved(false);
                  }}
                />
                {HUB_CHIPS.map((c) => (
                  <CityChip
                    key={c.label}
                    label={c.label}
                    active={city === c.label}
                    onClick={() => {
                      setCity(c.label);
                      setPreferencesSaved(false);
                    }}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2 text-base font-extrabold">
                <SlidersHorizontal className="size-5 text-primary" />
                {t("شحال من كيلومتر؟", "Quel rayon de recherche ?")}
              </div>
              <div className="scroll-row -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {distanceFilters.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => {
                      setFilter(f.id);
                      setPreferencesSaved(false);
                    }}
                    className={`min-h-12 shrink-0 rounded-2xl border-2 px-5 text-base font-extrabold ${
                      filter === f.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground"
                    }`}
                  >
                    {fr ? (f.id === "all" ? "Tout" : `Moins de ${f.max} km`) : f.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center gap-2 text-base font-extrabold">
                <Package className="size-5 text-primary" />
                {t("نوع الحمولة", "Type de chargement")}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {cargoChips.map((cargo) => {
                  const Icon = cargo.icon;
                  const active = cargoQuery === cargo.id;
                  return (
                    <button
                      key={fr ? cargo.fr : cargo.label}
                      type="button"
                      onClick={() => {
                        setCargoQuery(cargo.id);
                        setPreferencesSaved(false);
                        playSfx("tap");
                      }}
                      aria-pressed={active}
                      className={`flex min-h-16 items-center justify-center gap-2 rounded-2xl border-2 px-3 text-base font-extrabold ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-secondary text-foreground"
                      }`}
                    >
                      <Icon className="size-6 shrink-0" />
                      {fr ? cargo.fr : cargo.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <Button
              type="button"
              onClick={() => {
                localStorage.setItem(AVAIL_KEY, available ? "1" : "0");
                localStorage.setItem(CITY_KEY, city);
                localStorage.setItem(
                  PREFS_KEY,
                  JSON.stringify({ distance: filter, cargo: cargoQuery }),
                );
                updateAccount({ available });
                setPreferencesSaved(true);
                playSfx("success");
                toast.success(t("تحفظات التفضيلات ديالك", "Préférences enregistrées"), {
                  description: city || t("الموقع ديالك عبر GPS", "Votre position GPS"),
                });
              }}
              className="min-h-16 w-full rounded-2xl text-lg font-extrabold shadow-soft [&_svg]:size-7"
            >
              {preferencesSaved ? <Check /> : <Save />}
              {preferencesSaved
                ? t("تحفظات بنجاح", "Enregistrées")
                : t("حفظ التفضيلات", "Enregistrer les préférences")}
            </Button>
          </section>

          <VoiceBanner
            message={t(
              "سمع الطلب الصوتي، وجاوب بضغطة وحدة: قبول الثمن ولا عرض مضاد",
              "Écoutez la demande et répondez en un clic : prix accepté ou contre-offre",
            )}
          />

          <div className="flex items-center justify-between rounded-2xl bg-primary-soft px-4 py-3">
            <span className="text-sm font-bold text-accent-foreground">
              {boardLoading
                ? t("كنجيبو الطلبات…", "Chargement des demandes…")
                : fr
                  ? `${visible.length} demande(s) à proximité`
                  : `${visible.length} طلب قريب منك`}
            </span>
            <LiveBadge label={t("مباشر", "En direct")} />
          </div>

          {boardLoading && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border px-4 py-3 text-sm font-bold text-muted-foreground">
              <RefreshCw className="size-4 animate-spin" />
              {t("كنحدثو لائحة الطلبات…", "Actualisation des demandes…")}
            </div>
          )}

          {boardError && !boardLoading && (
            <div className="space-y-2 rounded-2xl border-2 border-destructive bg-destructive/10 px-4 py-3 text-sm font-extrabold text-destructive">
              <p>{boardError}</p>
              <button
                type="button"
                onClick={() => void refreshBoard().catch(() => {})}
                className="min-h-10 w-full rounded-xl border-2 border-destructive px-4 text-sm font-extrabold"
              >
                {t("عاود المحاولة", "Réessayer")}
              </button>
            </div>
          )}

          {incompleteCount > 0 && (
            <div className="rounded-2xl border-2 border-dashed border-border px-4 py-3 text-center text-xs font-bold text-muted-foreground">
              {fr
                ? `${incompleteCount} demande(s) incomplète(s) — masquée(s) jusqu’à correction`
                : `${incompleteCount} طلب فيه بيانات ناقصة (بلا مدن ولا بثمن 0) — مخبّي حتى يتصحح`}
            </div>
          )}

          {!available && (
            <div className="rounded-2xl border-2 border-dashed border-border px-4 py-3 text-center text-xs font-bold text-muted-foreground">
              {t(
                "راك غير متاح — الطلبات كتبان ولكن ما غاديش توصلك إشعارات جديدة",
                "Vous êtes indisponible — les demandes restent visibles, sans nouvelles notifications",
              )}
            </div>
          )}

          <Link
            to="/my-bids"
            className="flex min-h-12 items-center justify-between rounded-2xl border-2 border-primary bg-primary-soft px-4 text-base font-extrabold text-accent-foreground active:scale-95"
          >
            <span>{t("سجل العروض ديالي", "Historique de mes offres")}</span>
            <span className="rounded-full bg-primary px-3 py-1 text-sm text-primary-foreground">
              {myOpenBids}
            </span>
          </Link>

          <Link
            to="/my-trips"
            className="flex min-h-12 items-center justify-between rounded-2xl border-2 border-border bg-card px-4 text-base font-extrabold text-foreground active:scale-95"
          >
            <span>{t("رحلاتي", "Mes trajets")}</span>
            <span className="text-sm font-bold text-primary">
              {t("شوف السجل", "Voir l’historique")}
            </span>
          </Link>

          {!base && (
            <div className="rounded-2xl border-2 border-dashed border-border px-4 py-3 text-center text-xs font-bold text-muted-foreground">
              {geoStatus === "denied"
                ? t(
                    "الموقع مغلق — فعّل GPS ولا اختار المدينة ديالك باش نحسبو المسافة",
                    "Localisation désactivée — activez le GPS ou choisissez votre ville",
                  )
                : t(
                    "كنحددو موقعك باش نرتبو الطلبات من الأقرب ليك",
                    "Localisation en cours pour trier les demandes à proximité",
                  )}
            </div>
          )}

          {visible.length === 0 && !boardLoading && !boardError && (
            <div className="rounded-2xl border-2 border-dashed border-border p-8 text-center">
              <Package className="mx-auto size-10 text-muted-foreground" />
              <p className="mt-3 text-sm font-bold text-muted-foreground">
                {t(
                  "لا توجد طلبات حالياً. حيد للحساب ديال مول السلعة وسير طلب باش تشوف كيفاش كيوصل.",
                  "Aucune demande pour le moment.",
                )}
              </p>
              <div className="mt-5 flex flex-col gap-3">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={async () => {
                    setRefreshing(true);
                    playSfx("tap");
                    try {
                      await refreshBoard();
                      toast(t("تحديث الطلبات", "Actualiser les demandes"), {
                        description: t("تم تحديث قائمة الطلبات", "Liste actualisée"),
                      });
                    } catch (e) {
                      toast.error(
                        t("ما قدرناش نحدثو الطلبات", "Impossible d’actualiser les demandes"),
                        {
                          description:
                            e instanceof Error
                              ? e.message
                              : t("شوف الاتصال بالإنترنت", "Vérifiez votre connexion Internet"),
                        },
                      );
                    } finally {
                      setRefreshing(false);
                    }
                  }}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-border bg-card px-5 py-3 text-base font-bold text-foreground transition-colors hover:bg-secondary active:scale-95 disabled:opacity-60"
                >
                  <RefreshCw className={`size-5 ${refreshing ? "animate-spin" : ""}`} />
                  {t("تحديث الطلبات", "Actualiser les demandes")}
                </button>
              </div>
            </div>
          )}

          {visible.map(({ load: l, km, fits }) => (
            <LoadCard
              key={l.id}
              load={l}
              km={km}
              fits={fits}
              myBid={myBidFor(l.id)}
              onBid={async (price, kind, voiceNote) => {
                await addBid({ loadId: l.id, price, kind, voiceNote });
                updateRequest({
                  pickup: l.pickup,
                  destination: l.destination,
                  pickupPoint: l.pickupPoint,
                  destinationPoint: l.destinationPoint,
                  truck: l.truck,
                });
              }}
            />
          ))}
        </div>
      </PhoneFrame>
    </div>
  );
}

function CityChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 rounded-full border-2 px-4 py-2 text-sm font-bold ${
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card text-muted-foreground"
      }`}
    >
      {label}
    </button>
  );
}

function LoadCard({
  load,
  myBid,
  km,
  fits,
  onBid,
}: {
  load: Load;
  myBid: ReturnType<ReturnType<typeof useHamoula>["myBidFor"]>;
  km: number | null;
  /** False when the cargo weight exceeds the driver's truck payload. */
  fits: boolean;
  onBid: (
    price: number,
    kind: "accepted-price" | "counter",
    voiceNote: { duration: number; transcript: string; audioUrl?: string } | null,
  ) => Promise<void>;
}) {
  const fr = useAppLanguage() === "fr";
  const t = (ar: string, french: string) => (fr ? french : ar);
  const [counter, setCounter] = useState(String(load.price + 100));
  const [sheet, setSheet] = useState(false);
  const [recording, setRecording] = useState(false);
  const [listening, setListening] = useState(false);
  /** منع الضغط المتكرر: عرض واحد فقط لكل ضغطة. */
  const [sending, setSending] = useState(false);
  const sendLock = useRef(false);
  const truck = findTruck(load.truck);
  const truckLabel = truck.label;
  const tripKm = roadDistanceKm(load.pickupPoint, load.destinationPoint);
  const spokenSummary = `طلب من ${load.pickup} إلى ${load.destination}. الحمولة ${load.cargo || "بضاعة"}. الثمن المقترح ${load.price} درهم.`;

  useEffect(() => () => stopSpeaking(), []);

  const submitBid = async (
    price: number,
    kind: "accepted-price" | "counter",
    voiceNote: { duration: number; transcript: string; audioUrl?: string } | null = null,
  ) => {
    if (sendLock.current) return false;
    if (!Number.isFinite(price) || price <= 0) {
      toast.error(t("الثمن غير صالح", "Prix invalide"));
      return false;
    }
    sendLock.current = true;
    setSending(true);
    try {
      await onBid(price, kind, voiceNote);
      playSfx("send");
      toast.success(
        voiceNote
          ? t("تبعت النص مع العرض", "Texte envoyé avec l’offre")
          : t("تبعت العرض ديالك", "Offre envoyée"),
        {
          description: fr
            ? `${price} MAD · en attente de la réponse de l’expéditeur`
            : `${price} درهم · كنتسناو جواب مول السلعة`,
        },
      );
      return true;
    } catch {
      playSfx("error");
      toast.error(t("ما تسجلش العرض", "L’offre n’a pas été enregistrée"), {
        description: t("عاود المحاولة من فضلك.", "Veuillez réessayer."),
      });
      return false;
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  };
  // Never show success or open a trip until the server confirms the bid;
  // BidNotifications handles the transition once the shipper accepts it.
  const sendCounter = (extra: number) => void submitBid(load.price + extra, "counter");

  return (
    <article className="space-y-4 rounded-3xl border-2 border-primary bg-card p-4 shadow-soft">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-base font-extrabold">{load.shipper}</h3>
          <p className="text-xs font-semibold text-muted-foreground">{truckLabel}</p>
        </div>
        <div className="text-left">
          <div className="text-2xl font-extrabold text-primary">{load.price}</div>
          <div className="text-[11px] font-bold text-muted-foreground">
            {t("درهم مقترح", "MAD proposés")}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {km !== null && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-xs font-extrabold text-accent-foreground">
            <MapPin className="size-3.5" />
            {fr ? `À ${kmText(km)} km` : distanceLabel(km)}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-extrabold text-muted-foreground">
          <RouteIcon className="size-3.5" />
          {fr ? `Distance du trajet ${kmText(tripKm)} km` : `مسافة الرحلة ${kmText(tripKm)} كم`}
        </span>
      </div>

      <div className="rounded-2xl bg-secondary px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-extrabold">
          <MapPin className="size-4 text-primary" />
          <span>{load.pickup || t("نقطة التحميل", "Point de chargement")}</span>
          <span className="text-primary">➔</span>
          <Navigation className="size-4 text-primary" />
          <span>{load.destination || t("الوجهة", "Destination")}</span>
        </div>
        <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
          <Weight className="size-3.5" />
          {load.cargo ? `${load.cargo} · ` : ""}
          {load.capacity ? `${load.capacity} · ` : ""}
          {truck?.hint ?? truckLabel}
        </div>
      </div>

      <Button
        type="button"
        onClick={() => {
          if (listening) {
            stopSpeaking();
            setListening(false);
            return;
          }
          setListening(true);
          speak(load.voiceNote?.transcript || spokenSummary, () => setListening(false));
        }}
        className="min-h-16 w-full rounded-2xl bg-accent text-lg font-extrabold text-accent-foreground shadow-none hover:bg-accent/90 [&_svg]:size-8"
      >
        <Volume2 />
        {listening
          ? t("حبس الصوت", "Arrêter l’audio")
          : t("سمع تفاصيل الطلب", "Écouter la demande")}
      </Button>

      {load.voiceNote && (
        <VoiceNotePlayer
          title={t("الطلب الصوتي ديال مول السلعة", "Demande vocale de l’expéditeur")}
          duration={load.voiceNote.duration}
          transcript={load.voiceNote.transcript}
          audioUrl={load.voiceNote.audioUrl}
          tone="primary"
        />
      )}

      <ContactActions
        seed={load.id}
        {...(load.shipperPhone ? { phone: load.shipperPhone } : {})}
        name={fr ? `Contacter ${load.shipper}` : `تواصل مع ${load.shipper}`}
        compact
      />

      {!fits ? null : myBid ? (
        <div className="rounded-2xl bg-primary-soft px-4 py-3 text-sm font-bold text-accent-foreground">
          {fr
            ? `Offre envoyée : ${myBid.price} MAD · en attente de la réponse`
            : `تبعت العرض ديالك: ${myBid.price} درهم · كنتسناو جواب مول السلعة`}
        </div>
      ) : (
        <>
          <Button
            disabled={sending}
            aria-busy={sending}
            onClick={() => void submitBid(load.price, "accepted-price")}
            className="min-h-16 w-full rounded-2xl text-lg font-extrabold [&_svg]:size-7"
          >
            <Check className="size-7" />
            {sending
              ? t("كنسيفطو العرض…", "Envoi de l’offre…")
              : t("قبول الثمن", "Accepter le prix")}
          </Button>

          <div className="grid grid-cols-2 gap-3">
            {[50, 100].map((extra) => (
              <Button
                key={extra}
                type="button"
                variant="outline"
                disabled={sending}
                onClick={() => sendCounter(extra)}
                className="min-h-16 rounded-2xl border-2 border-primary bg-primary-soft text-lg font-extrabold text-accent-foreground"
              >
                <Banknote />
                {fr ? `+${extra} MAD` : `+${extra} درهم`}
              </Button>
            ))}
          </div>

          <button
            disabled={sending}
            onClick={() => {
              setCounter(String(load.price + 100));
              setSheet(true);
            }}
            className="flex w-full items-center justify-center gap-3 rounded-2xl border-2 border-primary py-4 text-lg font-extrabold text-primary"
          >
            <Banknote className="size-6" />
            {t("تقديم عرض ثمن مضاد", "Proposer une contre-offre")}
          </button>

          <button
            disabled={sending}
            onClick={() => setRecording(true)}
            className="flex w-full items-center justify-center gap-3 rounded-2xl bg-accent py-4 text-lg font-extrabold text-accent-foreground active:opacity-90"
          >
            <Mic className="size-7" />
            {t("عرض بالإملاء الصوتي", "Dicter une offre")}
          </button>

          {sheet && (
            <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 p-0">
              <div className="w-full max-w-[430px] space-y-4 rounded-t-3xl bg-card p-5">
                <div className="flex items-center justify-between">
                  <h4 className="text-lg font-extrabold">
                    {t("عرض ثمن مضاد", "Contre-offre de prix")}
                  </h4>
                  <button
                    onClick={() => setSheet(false)}
                    className="rounded-full border-2 border-border p-2"
                    aria-label={t("إغلاق", "Fermer")}
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <div className="flex items-center gap-3 rounded-2xl border-2 border-border bg-card px-4 py-3 focus-within:border-primary">
                  <Banknote className="size-5 text-primary" />
                  <input
                    inputMode="numeric"
                    autoFocus
                    value={counter}
                    onChange={(e) => setCounter(e.target.value.replace(/\D/g, ""))}
                    className="w-full bg-transparent text-3xl font-extrabold outline-none"
                  />
                  <span className="text-sm font-bold text-muted-foreground">
                    {t("درهم", "MAD")}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {[100, 200, 500].map((step) => (
                    <button
                      key={step}
                      onClick={() => setCounter(String((Number(counter) || load.price) + step))}
                      className="min-h-14 rounded-2xl border-2 border-primary bg-primary-soft text-lg font-extrabold text-accent-foreground"
                    >
                      {fr ? `+${step} MAD` : `+${step} درهم`}
                    </button>
                  ))}
                </div>

                <button
                  disabled={sending}
                  aria-busy={sending}
                  onClick={async () => {
                    if (await submitBid(Number(counter), "counter")) setSheet(false);
                  }}
                  className="w-full rounded-2xl bg-primary py-4 text-lg font-extrabold text-primary-foreground disabled:opacity-60"
                >
                  {sending
                    ? t("كنسيفطو…", "Envoi…")
                    : t("بعت العرض المضاد", "Envoyer la contre-offre")}
                </button>
              </div>
            </div>
          )}

          <VoiceRecorderSheet
            open={recording}
            onClose={() => setRecording(false)}
            title={t("إملاء العرض", "Dicter l’offre")}
            hint={t(
              "قول الثمن ديالك بالدرهم وراجعو قبل الإرسال. هنا كيتبعت الثمن والنص فقط.",
              "Dictez votre prix en dirhams, puis vérifiez-le. Seuls le prix et le texte sont envoyés ici.",
            )}
            transcriptOnly
            transcribeMode="price"
            onSend={async (note) => {
              const amount = spokenPriceMad(note.transcript);
              if (amount === null) {
                toast.error(
                  t(
                    "الثمن ماشي واضح — صححو بالدرهم",
                    "Prix non compris — corrigez le montant en dirhams",
                  ),
                );
                return false;
              }
              const ok = await submitBid(amount, "counter", note);
              if (ok) setRecording(false);
              return ok;
            }}
          />
        </>
      )}
    </article>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Offer, VoiceNote } from "./hamoula-data";
import { defaultDestination, defaultPickup, type LatLng } from "./hamoula-geo";
import { supabase } from "@/integrations/supabase/client";
import {
  clearDraft,
  fetchBoard,
  fetchDraft,
  isRealBid,
  isRealLoad,
  removeBid,
  removeOwnLoad,
  saveBid,
  respondToBid,
  updateOwnBid,
  saveDraft,
  saveLoad,
  saveLoadStatus,
} from "./hamoula-sync";
import { fetchAccount, migrateLocalAccounts, saveAccount } from "./hamoula-accounts";
import { notifyEvent } from "./push-client";

export type RoleId = "shipper" | "driver";

export type Profile = {
  id: string;
  name: string;
  role: RoleId;
  roleLabel: string;
  company: string;
  phone: string;
  rating: number;
  initials: string;
};

export const profiles: Profile[] = [
  {
    id: "p-shipper",
    name: "سعيد المرابط",
    role: "shipper",
    roleLabel: "صاحب بضاعة",
    company: "شركة الأطلس للتجارة",
    phone: "0661 22 44 88",
    rating: 4.8,
    initials: "س م",
  },
  {
    id: "p-driver",
    name: "يوسف العلمي",
    role: "driver",
    roleLabel: "صاحب شاحنة",
    company: "شاحنة متوسطة · 12345 - أ - 20",
    phone: "0670 11 33 55",
    rating: 4.9,
    initials: "ي ع",
  },
];

export type TripStatus =
  "draft" | "searching" | "matched" | "enroute" | "loaded" | "delivered" | "cancelled";

export type TripRequest = {
  pickup: string;
  destination: string;
  /** Free-text cargo description written (or dictated) by the shipper. */
  cargo: string;
  pickupPoint: LatLng;
  destinationPoint: LatLng;
  truck: string;
  /** Selected capacity chip label, e.g. "3.5 طن". */
  capacity?: string;
  price: number;
  status: TripStatus;
  acceptedOffer: Offer | null;
  voiceNote: VoiceNote | null;
  updatedAt: number;
  /** Id of the published request this trip belongs to (null while a draft). */
  loadId?: string | null;
};

/** A cargo request published by a shipper — visible in the driver feed. */
export type Load = {
  id: string;
  shipper: string;
  /** Contact number of the shipper (call / WhatsApp from the driver dashboard). */
  shipperPhone?: string | undefined;
  pickup: string;
  destination: string;
  cargo: string;
  pickupPoint: LatLng;
  destinationPoint: LatLng;
  truck: string;
  capacity?: string | undefined;
  price: number;
  voiceNote: VoiceNote | null;
  createdAt: number;
  status: "open" | "assigned";
  /** Lifecycle of the transport itself, persisted in the shared backend. */
  tripStatus?: TripStatus;
  acceptedOffer?: Offer | null;
};

/** A driver answer to a load: either the suggested price or a counter-offer. */
export type Bid = {
  id: string;
  loadId: string;
  driverId: string;
  driver: string;
  driverPhone?: string | undefined;
  truck: string;
  plate: string;
  rating: number;
  trips: number;
  price: number;
  etaMin: number;
  kind: "accepted-price" | "counter";
  voiceNote: VoiceNote | null;
  shipperReply: VoiceNote | null;
  status: "pending" | "accepted" | "declined";
  createdAt: number;
};

const defaultRequest: TripRequest = {
  pickup: "",
  destination: "",
  cargo: "",
  pickupPoint: defaultPickup,
  destinationPoint: defaultDestination,
  // No default truck: the shipper must choose one of the 8 vehicle cards.
  truck: "",
  capacity: "",
  price: 0,
  status: "draft",
  acceptedOffer: null,
  voiceNote: null,
  updatedAt: 0,
};

export function bidToOffer(b: Bid): Offer {
  return {
    id: b.id,
    driver: b.driver,
    truck: b.truck,
    rating: b.rating,
    trips: b.trips,
    price: b.price,
    eta: `${b.etaMin} دقيقة`,
    plate: b.plate,
  };
}

type Board = { loads: Load[]; bids: Bid[]; request: TripRequest };

/** Prototype account: phone is the credential, email is optional. */
export type Account = {
  name: string;
  phone: string;
  email?: string;
  role: RoleId;
  /** Driver only: capacity in tons, e.g. "3.5". */
  truckTons?: string;
  /** Driver only: vehicle kind label. */
  truckType?: string;
  /** Driver only: licence plate number. */
  truckPlate?: string;
  /** Driver only: availability (متوفر / غير متوفر). */
  available?: boolean;
};

/** Digits-only key used to look an account up by phone. */
export function phoneKey(phone: string) {
  const d = phone.replace(/\D/g, "");
  if (d.startsWith("00212")) return `0${d.slice(5)}`;
  if (d.startsWith("212")) return `0${d.slice(3)}`;
  return d;
}

type Ctx = {
  profile: Profile;
  switchProfile: (id: string) => void;
  account: Account | null;
  /** حالة جلسة Auth الحقيقية (ماشي الحساب المحفوظ محلياً). */
  sessionState: SessionState;
  /** True only when a valid Supabase session backs the account. */
  authed: boolean;
  /** True once localStorage has been read on the client. */
  ready: boolean;
  signIn: (account: Account) => void;
  signOut: () => void;
  /** Look an existing account up by phone number in the shared database. */
  findAccount: (phone: string) => Promise<Account | null>;
  /** Edit the signed-in account (name, role, truck…). */
  updateAccount: (patch: Partial<Account>) => void;

  request: TripRequest;
  updateRequest: (patch: Partial<TripRequest>) => void;
  resetRequest: () => void;
  /** When true the active trip advances on its own (demo live feed). */
  tripLive: boolean;
  setTripLive: (v: boolean) => void;
  loads: Load[];
  bids: Bid[];
  activeLoad: Load | null;
  publishLoad: (patch: Partial<TripRequest>) => Promise<Load>;
  addBid: (input: {
    loadId: string;
    price: number;
    kind: Bid["kind"];
    voiceNote?: VoiceNote | null;
  }) => Promise<Bid>;
  acceptBid: (bidId: string) => Promise<Bid | null>;
  declineBid: (bidId: string) => Promise<void>;
  openTrip: (loadId: string) => void;
  /** Driver pulls back a pending bid. */
  withdrawBid: (bidId: string) => Promise<void>;
  /** Driver edits the price of a pending bid (counter-offer from history). */
  updateBidPrice: (bidId: string, price: number) => Promise<void>;
  replyToBid: (bidId: string, note: VoiceNote) => void;
  myBidFor: (loadId: string) => Bid | null;
  /** Requests published by the signed-in shipper ("طلباتي"), newest first. */
  myLoads: Load[];
  /** Transports the signed-in driver won ("رحلاتي"), newest first. */
  myTrips: Load[];
  /** Offers sent by the signed-in driver ("عروضي"). */
  myBids: Bid[];
  /** Cancel a request (ملغى) — it stays in the history. */
  cancelRequest: (loadId?: string) => Promise<void>;
  /** Delete a request forever (and related offers) from the shared backend. */
  deleteRequest: (loadId: string) => Promise<void>;
  /** Unfinished request restored from the backend, if any. */
  pendingDraft: Partial<TripRequest> | null;
  /** Keep the unfinished request (متابعة الطلب غير المكتمل). */
  resumeDraft: () => Partial<TripRequest> | null;
  /** Throw the unfinished request away. */
  discardDraft: () => void;
  /** Live driver GPS position (null until granted). */
  myLocation: LatLng | null;
  geoStatus: GeoStatus;
  requestLocation: () => void;
  /** Pull the latest loads and bids from the shared backend. */
  refreshBoard: () => Promise<void>;
  /** True while the board (loads + bids) is being fetched. */
  boardLoading: boolean;
  /** Human message when the last board fetch failed (null when fine). */
  boardError: string | null;
};

export type GeoStatus = "idle" | "locating" | "granted" | "denied" | "unsupported";

/** حالة جلسة Auth: كنفرقو بين انقطاع الشبكة وبين جلسة ملغاة فعلياً. */
export type SessionState = "checking" | "authenticated" | "offline" | "signed-out";

/** خطأ شبكة (fetch failed / offline) ماشي خطأ صلاحية توكن. */
function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = (e as { message?: string } | null)?.message?.toLowerCase() ?? "";
  const name = (e as { name?: string } | null)?.name ?? "";
  return (
    name === "AuthRetryableFetchError" ||
    msg.includes("failed to fetch") ||
    msg.includes("network") ||
    msg.includes("load failed") ||
    msg.includes("timeout")
  );
}

const HamoulaContext = createContext<Ctx | null>(null);

const STORAGE_KEY = "hamoula-profile";
const BOARD_KEY = "hamoula-board";
const ACCOUNT_KEY = "hamoula-account";
const ACCOUNTS_KEY = "hamoula-accounts";
const ACCOUNTS_MIGRATED_KEY = "hamoula-accounts-migrated";
/** كيتحط غير منين المستخدم يضغط «خروج من الحساب» — باش نفرقو على انقطاع الشبكة. */
const SIGNED_OUT_KEY = "hamoula-signed-out";

const GEO_KEY = "hamoula-location";

const shipperName = profiles[0]!.name;

export const tripOrder: TripStatus[] = ["matched", "enroute", "loaded", "delivered"];

export function HamoulaProvider({ children }: { children: ReactNode }) {
  const [profileId, setProfileId] = useState(profiles[0]!.id);
  const [board, setBoard] = useState<Board>({ loads: [], bids: [], request: defaultRequest });
  const [account, setAccount] = useState<Account | null>(null);
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [ready, setReady] = useState(false);
  const [myLocation, setMyLocation] = useState<LatLng | null>(null);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>("idle");
  const watchId = useRef<number | null>(null);
  const hydrated = useRef(false);
  const boardRef = useRef(board);
  boardRef.current = board;
  /** True while a publish is in flight — blocks the draft autosave race. */
  const publishingRef = useRef(false);

  const requestLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("unsupported");
      return;
    }
    setGeoStatus((s) => (s === "granted" ? s : "locating"));
    const onOk = (pos: GeolocationPosition) => {
      const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setMyLocation(p);
      setGeoStatus("granted");
      localStorage.setItem(GEO_KEY, JSON.stringify(p));
    };
    const onErr = () => setGeoStatus("denied");
    navigator.geolocation.getCurrentPosition(onOk, onErr, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 30000,
    });
    if (watchId.current === null) {
      watchId.current = navigator.geolocation.watchPosition(onOk, onErr, {
        enableHighAccuracy: true,
        maximumAge: 15000,
      });
    }
  }, []);

  useEffect(
    () => () => {
      if (watchId.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
      }
    },
    [],
  );

  // The signed-in account's stored role is authoritative: never infer it from the
  // current screen or from a locally switched demo profile.
  const baseProfile = account
    ? (profiles.find((p) => p.role === account.role) ?? profiles[0]!)
    : (profiles.find((p) => p.id === profileId) ?? profiles[0]!);
  const profile: Profile = useMemo(
    () =>
      account
        ? {
            ...baseProfile,
            name: account.name,
            phone: account.phone,
            initials: account.name
              .trim()
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0])
              .join(" "),
          }
        : baseProfile,
    [account, baseProfile],
  );

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && profiles.some((p) => p.id === saved)) setProfileId(saved);
    const raw = localStorage.getItem(BOARD_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Board;
        // Demo/mock rows are disabled: only real database rows are shown.
        setBoard({
          ...parsed,
          loads: parsed.loads.filter((l) => isRealLoad(l.id)),
          bids: parsed.bids.filter((b) => isRealBid(b.driverId)),
        });
      } catch {
        /* ignore corrupt board; DB sync will fill real loads */
      }
    }
    const rawGeo = localStorage.getItem(GEO_KEY);
    if (rawGeo) {
      try {
        setMyLocation(JSON.parse(rawGeo) as LatLng);
      } catch {
        /* ignore corrupt location */
      }
    }

    const rawAccount = localStorage.getItem(ACCOUNT_KEY);
    if (rawAccount) {
      try {
        const local = JSON.parse(rawAccount) as Account;
        setAccount(local);
        // The shared database is authoritative for name/role/truck details.
        void fetchAccount(local.phone).then((remote) => {
          if (remote) {
            setAccount(remote);
            localStorage.setItem(ACCOUNT_KEY, JSON.stringify(remote));
          } else {
            void saveAccount(local);
          }
        });
      } catch {
        /* ignore corrupt account */
      }
    }

    // One-time lift of device-only accounts into the shared database.
    if (!localStorage.getItem(ACCOUNTS_MIGRATED_KEY)) {
      try {
        const all = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]") as Account[];
        if (all.length) void migrateLocalAccounts(all);
      } catch {
        /* ignore corrupt registry */
      }
      localStorage.setItem(ACCOUNTS_MIGRATED_KEY, "1");
    }
    hydrated.current = true;
    setReady(true);

    // استرجاع الجلسة: كنعتمدو على Supabase (refresh token) ماشي على الحساب المحلي.
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        const session = data.session;
        if (session) {
          // كنتأكدو أن التوكن مازال صالح عند الخادم (كيتجدد أوتوماتيكياً).
          const { data: userData, error: userErr } = await supabase.auth.getUser();
          if (userErr) {
            if (isNetworkError(userErr)) {
              setSessionState("offline");
              return;
            }
            // جلسة ملغاة فعلياً.
            await supabase.auth.signOut();
            setSessionState("signed-out");
            setAccount(null);
            localStorage.removeItem(ACCOUNT_KEY);
            return;
          }
          const sessionPhone = userData.user?.phone;
          setSessionState("authenticated");
          if (sessionPhone) {
            const remote = await fetchAccount(sessionPhone);
            if (remote) {
              setAccount(remote);
              localStorage.setItem(ACCOUNT_KEY, JSON.stringify(remote));
            }
          }
          return;
        }
        // ما كايناش جلسة: إلا كانت الشبكة مقطوعة كنحتافظو بالحساب بلا اعتباره داخل.
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setSessionState("offline");
          return;
        }
        setSessionState("signed-out");
        setAccount(null);
        localStorage.removeItem(ACCOUNT_KEY);
      } catch (e) {
        // فشل شبكي: ما كنمسحوش الحساب، ولكن ما كنعتبروهش تسجيل دخول صالح.
        if (isNetworkError(e)) setSessionState("offline");
        else setSessionState("signed-out");
      }
    })();

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        if (session) setSessionState("authenticated");
        return;
      }
      if (event !== "SIGNED_OUT") return;
      setSessionState("signed-out");
      setAccount(null);
      localStorage.removeItem(ACCOUNT_KEY);
    });

    // Keep the other role's tab in sync — same board, two users.
    const onStorage = (e: StorageEvent) => {
      if (e.key === BOARD_KEY && e.newValue) {
        try {
          setBoard(JSON.parse(e.newValue) as Board);
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      authSub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    localStorage.setItem(BOARD_KEY, JSON.stringify(board));
  }, [board]);

  const switchProfile = useCallback((id: string) => {
    setProfileId(id);
    localStorage.setItem(STORAGE_KEY, id);
  }, []);

  /** Local "accounts database": every registered phone number on this device. */
  const saveToRegistry = useCallback((next: Account) => {
    let all: Account[] = [];
    try {
      all = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]") as Account[];
    } catch {
      all = [];
    }
    const key = phoneKey(next.phone);
    const merged = [next, ...all.filter((a) => phoneKey(a.phone) !== key)];
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(merged));
  }, []);

  /** Shared database lookup, with the on-device registry as offline fallback. */
  const findAccount = useCallback(
    async (phone: string): Promise<Account | null> => {
      const key = phoneKey(phone);
      if (!key) return null;
      const remote = await fetchAccount(key);
      if (remote) {
        saveToRegistry(remote);
        return remote;
      }
      if (typeof localStorage === "undefined") return null;
      try {
        const all = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]") as Account[];
        const local = all.find((a) => phoneKey(a.phone) === key) ?? null;
        // Heal the shared database with an account that only existed locally.
        if (local) void saveAccount(local);
        return local;
      } catch {
        return null;
      }
    },
    [saveToRegistry],
  );

  const signIn = useCallback(
    (next: Account) => {
      setAccount(next);
      localStorage.removeItem(SIGNED_OUT_KEY);
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next));
      saveToRegistry(next);
      void saveAccount(next);
      const target = profiles.find((p) => p.role === next.role) ?? profiles[0]!;
      setProfileId(target.id);
      localStorage.setItem(STORAGE_KEY, target.id);
    },
    [saveToRegistry],
  );

  const updateAccount = useCallback(
    (patch: Partial<Account>) => {
      setAccount((cur) => {
        if (!cur) return cur;
        const next = { ...cur, ...patch };
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next));
        saveToRegistry(next);
        void saveAccount(next);
        return next;
      });
    },
    [saveToRegistry],
  );

  const signOut = useCallback(() => {
    setAccount(null);
    localStorage.setItem(SIGNED_OUT_KEY, "1");
    localStorage.removeItem(ACCOUNT_KEY);
    // End the verified phone session too — the account row stays in the database.
    void supabase.auth.signOut();
  }, []);

  const updateRequest = useCallback((patch: Partial<TripRequest>) => {
    setBoard((b) => ({ ...b, request: { ...b.request, ...patch, updatedAt: Date.now() } }));
  }, []);

  const resetRequest = useCallback(() => setBoard((b) => ({ ...b, request: defaultRequest })), []);

  // ---- Shared backend sync -------------------------------------------------
  const accountPhone = account ? phoneKey(account.phone) : "";
  const driverKey = account?.role === "driver" && accountPhone ? `d-${accountPhone}` : "";

  const [boardLoading, setBoardLoading] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  /** آخر حالة جات من القاعدة — ما نعاودوش نكتبوها (الطرف الآخر ما عندوش الحق). */
  const serverStatusRef = useRef<{ loadId: string; status: TripStatus } | null>(null);
  const loadsRef = useRef<Load[]>([]);
  loadsRef.current = board.loads;

  /** Pull requests + offers from the shared database. */
  const refreshFromDb = useCallback(async () => {
    setBoardLoading(true);
    try {
      const remote = await fetchBoard();
      setBoard((b) => {
        // الطرف الآخر بدّل حالة الرحلة؟ نزامنو الرحلة المفتوحة مع القاعدة.
        const live = b.request.loadId
          ? remote.loads.find((l) => l.id === b.request.loadId)
          : undefined;
        const remoteStatus = live?.tripStatus as TripStatus | undefined;
        const syncRequest =
          live && remoteStatus && b.request.status !== "draft" && remoteStatus !== b.request.status;
        if (live && remoteStatus)
          serverStatusRef.current = { loadId: live.id, status: remoteStatus };
        return {
          ...b,
          loads: remote.loads,
          bids: remote.bids.filter((bid) => isRealBid(bid.driverId)),
          request: syncRequest
            ? {
                ...b.request,
                status: remoteStatus!,
                acceptedOffer: live!.acceptedOffer ?? b.request.acceptedOffer,
              }
            : b.request,
        };
      });
      setBoardError(null);
    } catch (err) {
      console.error("[hamoula] refreshBoard فشل", err);
      setBoardError("ما قدرناش نجيبو الطلبات. تحقق من الاتصال بالإنترنت وعاود المحاولة.");
      throw err;
    } finally {
      setBoardLoading(false);
    }
  }, []);

  useEffect(() => {
    // ما كنجلبوش الطلبات/العروض قبل ما تتأكد الجلسة — كانت كتعطي 401 عند أول دخول.
    if (!ready || sessionState !== "authenticated") return;
    void refreshFromDb().catch(() => {});
    const channel = supabase
      .channel("hamoula-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "loads" }, () => {
        void refreshFromDb();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "bids" }, () => {
        void refreshFromDb();
      })
      .subscribe();
    // احتياط: إلا التحديث المباشر ما وصلش، كنعاودو نجيبو كل 8 ثواني باش الطرفين يبقاو متزامنين.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshFromDb().catch(() => {});
    }, 8000);
    return () => {
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [ready, sessionState, refreshFromDb]);

  // ---- Unfinished request draft (survives closing the app) -----------------
  const [pendingDraft, setPendingDraft] = useState<Partial<TripRequest> | null>(null);
  const draftVersionRef = useRef(0);

  useEffect(() => {
    if (!ready || !accountPhone || account?.role !== "shipper") return;
    let stale = false;
    const version = draftVersionRef.current;
    void fetchDraft(accountPhone).then((d) => {
      if (stale || version !== draftVersionRef.current || !d) return;
      if (d.pickup || d.destination || d.cargo) setPendingDraft(d);
    });
    return () => {
      stale = true;
    };
  }, [ready, accountPhone, account?.role]);

  const currentRequest = board.request;
  useEffect(() => {
    if (!ready || !accountPhone || account?.role !== "shipper") return;
    if (currentRequest.status !== "draft") return;
    const hasContent = Boolean(
      currentRequest.pickup || currentRequest.destination || currentRequest.cargo,
    );
    const t = setTimeout(() => {
      // Never re-save a draft while/after a publish is being finalized.
      if (publishingRef.current) return;
      if (hasContent) void saveDraft(accountPhone, currentRequest);
      else void clearDraft(accountPhone);
    }, 700);
    return () => clearTimeout(t);
  }, [ready, accountPhone, account?.role, currentRequest]);

  const resumeDraft = useCallback(() => {
    const d = pendingDraft;
    if (d) updateRequest({ ...d, status: "draft" });
    setPendingDraft(null);
    return d;
  }, [pendingDraft, updateRequest]);

  const discardDraft = useCallback(() => {
    draftVersionRef.current += 1;
    setPendingDraft(null);
    if (accountPhone) void clearDraft(accountPhone);
  }, [accountPhone]);

  // Live tracking is only an on/off display preference. Trip state never advances by timer.
  const [tripLive, setTripLive] = useState(false);
  const tripStatus = board.request.status;
  const currentLoadId = board.request.loadId ?? null;

  // Persist every lifecycle change of the active trip.
  useEffect(() => {
    if (!ready || !currentLoadId || tripStatus === "draft") return;
    const fromServer = serverStatusRef.current;
    if (fromServer && fromServer.loadId === currentLoadId && fromServer.status === tripStatus)
      return;
    // الحالة المحفوظة فالجهاز هي نفسها اللي فالقاعدة؟ ما كاين ما يتكتب.
    if (loadsRef.current.find((l) => l.id === currentLoadId)?.tripStatus === tripStatus) return;
    let cancelled = false;
    void (async () => {
      try {
        // السيرفر أولاً: الحالة كتتبدل فالواجهة غير بعد ما تتأكد فالقاعدة.
        await saveLoadStatus(currentLoadId, { tripStatus });
        if (cancelled) return;
        void notifyEvent("trip-status", { loadId: currentLoadId });
        setBoard((b) => ({
          ...b,
          loads: b.loads.map((l) => (l.id === currentLoadId ? { ...l, tripStatus } : l)),
        }));
      } catch (e) {
        console.error("[hamoula] saveLoadStatus فشل — الحالة ما تبدلاتش فالقاعدة", e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, currentLoadId, tripStatus]);

  const publishLoad = useCallback(
    async (patch: Partial<TripRequest>): Promise<Load> => {
      // عمليات محمية: خاص جلسة Auth صالحة (ماشي غير حساب محفوظ محلياً).
      if (sessionState !== "authenticated") {
        throw new Error("الجلسة غير متاحة حالياً. تحقق من الاتصال ثم أعد المحاولة.");
      }
      publishingRef.current = true;
      const id = `L-${Date.now()}`;
      // Build the new load explicitly, outside any React state update.
      const base = boardRef.current.request;
      const req: TripRequest = {
        ...base,
        ...patch,
        status: "searching",
        acceptedOffer: null,
        loadId: id,
        updatedAt: Date.now(),
      };
      const created: Load = {
        id,
        shipper: account?.role === "shipper" ? account.name : shipperName,
        shipperPhone: account?.role === "shipper" ? account.phone : undefined,
        pickup: req.pickup,
        destination: req.destination,
        cargo: req.cargo ?? "",
        pickupPoint: req.pickupPoint,
        destinationPoint: req.destinationPoint,
        truck: req.truck,
        capacity: req.capacity,
        price: req.price,
        voiceNote: req.voiceNote,
        createdAt: Date.now(),
        status: "open",
        tripStatus: "searching",
        acceptedOffer: null,
      };
      // Persist FIRST: the request is only "published" once the INSERT succeeds.
      try {
        await saveLoad(created);
      } catch (err) {
        console.error("[hamoula] publishLoad: حفظ الطلب فشل، ما غاديش يتنشر", err);
        publishingRef.current = false;
        throw err;
      }
      // The published request never lingers in the form state: start from a
      // brand-new empty request so reopening the page shows empty fields.
      setBoard((b) => ({
        request: { ...defaultRequest, updatedAt: Date.now() },
        loads: [created, ...b.loads],
        bids: b.bids,
      }));
      void notifyEvent("new-load");
      if (accountPhone) void clearDraft(accountPhone);
      setPendingDraft(null);
      publishingRef.current = false;
      return created;
    },
    [account, accountPhone, sessionState],
  );

  const addBid = useCallback<Ctx["addBid"]>(
    async ({ loadId, price, kind, voiceNote = null }) => {
      if (sessionState !== "authenticated" || account?.role !== "driver" || !driverKey) {
        throw new Error("خاص حساب سائق مسجل باش تقدم عرض");
      }
      const bid: Bid = {
        id: `B-${Date.now()}`,
        loadId,
        driverId: driverKey,
        driver: account.name,
        driverPhone: account.phone,
        truck: account.truckType ?? "",
        plate: account.truckPlate?.trim() ?? "",
        rating: 0,
        trips: 0,
        price,
        etaMin: 20,
        kind,
        voiceNote,
        shipperReply: null,
        status: "pending",
        createdAt: Date.now(),
      };
      // السيرفر أولاً: إلا فشل الحفظ ما كيتزادش العرض فالواجهة كأنو تسجل.
      await saveBid(bid);
      setBoard((b) => ({
        ...b,
        bids: [...b.bids.filter((x) => !(x.loadId === loadId && x.driverId === bid.driverId)), bid],
      }));
      void notifyEvent("new-bid", { loadId });
      return bid;
    },
    [account, driverKey, sessionState],
  );

  const acceptBid = useCallback(async (bidId: string): Promise<Bid | null> => {
    // السيرفر أولاً: إلا فشلت العملية فقاعدة البيانات ما كنبدلو حتى شيء فالواجهة.
    await respondToBid(bidId, "accepted");
    let accepted: Bid | null = null;
    setBoard((b) => {
      const bid = b.bids.find((x) => x.id === bidId);
      if (!bid) return b;
      accepted = { ...bid, status: "accepted" };
      const offer = bidToOffer(bid);
      // Persist: request becomes "تم قبول سائق", the winning offer is saved.
      // القبول عملية واحدة آمنة فالسيرفر: كتحسم العرض وترفض الباقي وتحدّث الطلب.
      const others = b.bids.filter((x) => x.loadId === bid.loadId && x.id !== bidId);
      void notifyEvent("bid-answer", { bidId });
      others.forEach((x) => void notifyEvent("bid-answer", { bidId: x.id }));
      return {
        loads: b.loads.map((l) =>
          l.id === bid.loadId
            ? {
                ...l,
                status: "assigned" as const,
                tripStatus: "matched" as const,
                acceptedOffer: offer,
              }
            : l,
        ),
        bids: b.bids.map((x) =>
          x.id === bidId
            ? { ...x, status: "accepted" as const }
            : x.loadId === bid.loadId
              ? { ...x, status: "declined" as const }
              : x,
        ),
        request: {
          ...b.request,
          loadId: bid.loadId,
          status: "matched",
          price: bid.price,
          acceptedOffer: offer,
          updatedAt: Date.now(),
        },
      };
    });
    return accepted;
  }, []);

  const declineBid = useCallback(async (bidId: string): Promise<void> => {
    // السيرفر أولاً: إلا فشل الـRPC ما كنعلموش العرض كمرفوض فالواجهة.
    await respondToBid(bidId, "rejected");
    setBoard((b) => ({
      ...b,
      bids: b.bids.map((x) => (x.id === bidId ? { ...x, status: "declined" as const } : x)),
    }));
    void notifyEvent("bid-answer", { bidId });
  }, []);

  /** كيفتح رحلة معينة (من «رحلاتي» ولا «طلباتي») باش التتبع والحالة يخدمو على الطلب الصحيح. */
  const openTrip = useCallback((loadId: string) => {
    setBoard((b) => {
      const l = b.loads.find((x) => x.id === loadId);
      if (!l) return b;
      // فتح الرحلة ماشي تغيير ديال الحالة — ما نعاودوش نكتبوها فالقاعدة.
      serverStatusRef.current = { loadId: l.id, status: (l.tripStatus ?? "matched") as TripStatus };
      return {
        ...b,
        request: {
          ...b.request,
          loadId: l.id,
          pickup: l.pickup,
          destination: l.destination,
          cargo: l.cargo,
          pickupPoint: l.pickupPoint,
          destinationPoint: l.destinationPoint,
          truck: l.truck,
          price: l.price,
          status: (l.tripStatus ?? "matched") as TripStatus,
          acceptedOffer: l.acceptedOffer ?? null,
          voiceNote: l.voiceNote,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const withdrawBid = useCallback(async (bidId: string) => {
    await removeBid(bidId);
    setBoard((b) => ({ ...b, bids: b.bids.filter((x) => x.id !== bidId) }));
  }, []);

  /** Cancel a request without deleting it — it stays visible as "ملغى". */
  const cancelRequest = useCallback(
    async (loadId?: string) => {
      const id = loadId ?? board.request.loadId ?? null;
      if (id) {
        // السيرفر أولاً: إلا فشل التغيير ما كيتعرضش الطلب كملغى فالواجهة.
        await saveLoadStatus(id, { tripStatus: "cancelled" });
        void notifyEvent("trip-status", { loadId: id });
      }
      setBoard((b) => ({
        ...b,
        loads: id
          ? b.loads.map((l) => (l.id === id ? { ...l, tripStatus: "cancelled" as const } : l))
          : b.loads,
        request:
          !loadId || loadId === b.request.loadId
            ? { ...b.request, status: "cancelled", updatedAt: Date.now() }
            : b.request,
      }));
    },
    [board.request.loadId],
  );

  const deleteRequest = useCallback(async (loadId: string) => {
    await removeOwnLoad(loadId);
    setBoard((b) => ({
      ...b,
      loads: b.loads.filter((l) => l.id !== loadId),
      bids: b.bids.filter((x) => x.loadId !== loadId),
      request:
        b.request.loadId === loadId ? { ...defaultRequest, updatedAt: Date.now() } : b.request,
    }));
  }, []);

  const updateBidPrice = useCallback(async (bidId: string, price: number) => {
    // السيرفر أولاً: إلا فشل التحديث ما كيتغيرش الثمن فالواجهة.
    await updateOwnBid(bidId, { price });
    setBoard((b) => ({
      ...b,
      bids: b.bids.map((x) =>
        x.id === bidId
          ? {
              ...x,
              price,
              kind: "counter" as const,
              status: "pending" as const,
              createdAt: Date.now(),
            }
          : x,
      ),
    }));
  }, []);

  const replyToBid = useCallback((bidId: string, note: VoiceNote) => {
    setBoard((b) => ({
      ...b,
      bids: b.bids.map((x) => (x.id === bidId ? { ...x, shipperReply: note } : x)),
    }));
  }, []);

  const activeLoad = board.loads.find((l) => l.status === "open") ?? board.loads[0] ?? null;

  const myBidFor = useCallback(
    (loadId: string) =>
      board.bids.find((x) => x.loadId === loadId && x.driverId === driverKey) ?? null,
    [board.bids, driverKey],
  );

  /** "طلباتي" — every request this shipper published, newest first. */
  const myLoads = useMemo(() => {
    if (account?.role !== "shipper") return [];
    const key = accountPhone;
    return board.loads
      .filter((l) => isRealLoad(l.id) && (!key || phoneKey(l.shipperPhone ?? "") === key))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [board.loads, account?.role, accountPhone]);

  /** "عروضي" — every offer this driver sent. */
  const myBids = useMemo(
    () =>
      board.bids.filter((x) => x.driverId === driverKey).sort((a, b) => b.createdAt - a.createdAt),
    [board.bids, driverKey],
  );

  /** "رحلاتي" — transports won by this driver (active + history). */
  const myTrips = useMemo(() => {
    const wonLoadIds = new Set(
      board.bids
        .filter((x) => x.driverId === driverKey && x.status === "accepted")
        .map((x) => x.loadId),
    );
    return board.loads
      .filter((l) => wonLoadIds.has(l.id))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [board.loads, board.bids, driverKey]);

  // Drivers get their position automatically once signed in.
  useEffect(() => {
    if (!ready || profile.role !== "driver") return;
    requestLocation();
  }, [ready, profile.role, requestLocation]);

  const value = useMemo(
    () => ({
      profile,
      switchProfile,
      account,
      sessionState,
      authed: sessionState === "authenticated",
      ready,
      signIn,
      signOut,
      findAccount,
      updateAccount,

      request: board.request,
      updateRequest,
      resetRequest,
      tripLive,
      setTripLive,
      loads: board.loads,
      bids: board.bids,
      activeLoad,
      publishLoad,
      addBid,
      acceptBid,
      declineBid,
      openTrip,
      withdrawBid,
      updateBidPrice,
      replyToBid,
      myBidFor,
      myLoads,
      myTrips,
      myBids,
      cancelRequest,
      deleteRequest,
      pendingDraft,
      resumeDraft,
      discardDraft,
      myLocation,
      geoStatus,
      requestLocation,
      refreshBoard: refreshFromDb,
      boardLoading,
      boardError,
    }),
    [
      profile,
      switchProfile,
      account,
      sessionState,
      ready,
      signIn,
      signOut,
      findAccount,
      updateAccount,

      board,
      activeLoad,
      updateRequest,
      resetRequest,
      tripLive,
      publishLoad,
      addBid,
      acceptBid,
      declineBid,
      openTrip,
      withdrawBid,
      updateBidPrice,
      replyToBid,
      myBidFor,
      myLoads,
      myTrips,
      myBids,
      cancelRequest,
      deleteRequest,
      pendingDraft,
      resumeDraft,
      discardDraft,
      myLocation,
      geoStatus,
      requestLocation,
      refreshFromDb,
      boardLoading,
      boardError,
    ],
  );

  return <HamoulaContext.Provider value={value}>{children}</HamoulaContext.Provider>;
}

export function useHamoula() {
  const ctx = useContext(HamoulaContext);
  if (!ctx) throw new Error("useHamoula must be used inside HamoulaProvider");
  return ctx;
}

export const statusLabels: Record<TripStatus, string> = {
  draft: "مسودة",
  searching: "منشور / كنقلبو على سائق",
  matched: "تم قبول سائق",
  enroute: "في الطريق",
  loaded: "تم تحميل البضاعة",
  delivered: "تم التسليم",
  cancelled: "ملغى",
};

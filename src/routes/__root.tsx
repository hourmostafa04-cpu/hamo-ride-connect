import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { HamoulaProvider } from "@/lib/hamoula-store";
import { Toaster } from "@/components/ui/sonner";
import { AuthGate } from "@/components/hamoula/AuthGate";
import { LastRouteTracker } from "@/components/hamoula/ResumeWhereYouLeft";
import { attachGlobalTapSound } from "@/lib/sfx";
import { loadPrefs } from "@/lib/notif-prefs";
import { PushPrompt } from "@/components/hamoula/PushPrompt";
import {
  applyLanguage,
  dirOf,
  readLanguage,
  type AppLanguage,
  useAppLanguage,
} from "@/lib/app-language";

function NotFoundComponent() {
  const fr = useAppLanguage() === "fr";
  const t = (ar: string, frText: string) => (fr ? frText : ar);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          {t("الصفحة ما لقايناش", "Page introuvable")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t(
            "الصفحة اللي كتقلب عليها ما بقاتش موجودة ولا تبدلات البلاصة ديالها.",
            "La page que vous cherchez n'existe pas ou a été déplacée.",
          )}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("رجوع للرئيسية", "Retour à l'accueil")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const fr = useAppLanguage() === "fr";
  const t = (ar: string, frText: string) => (fr ? frText : ar);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("تعذّر تحميل الصفحة", "Cette page n'a pas pu être chargée")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t(
            "وقع مشكل تقني من جهتنا. تقدر تعاود المحاولة أو ترجع للرئيسية.",
            "Une erreur technique est survenue. Vous pouvez réessayer ou retourner à l'accueil.",
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("عاود المحاولة", "Réessayer")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("رجوع للرئيسية", "Retour à l'accueil")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "مول طرانسبور | اختر دورك وابدأ النقل" },
      {
        name: "description",
        content:
          "منصة مول طرانسبور لنقل البضائع في المغرب: صاحب بضاعة أو صاحب شاحنة، ابدأ في دقائق.",
      },
      { property: "og:title", content: "مول طرانسبور | اختر دورك وابدأ النقل" },
      {
        property: "og:description",
        content:
          "منصة مول طرانسبور لنقل البضائع في المغرب: صاحب بضاعة أو صاحب شاحنة، ابدأ في دقائق.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "مول طرانسبور | اختر دورك وابدأ النقل" },
      {
        name: "twitter:description",
        content:
          "منصة مول طرانسبور لنقل البضائع في المغرب: صاحب بضاعة أو صاحب شاحنة، ابدأ في دقائق.",
      },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0d252317a860801848894af690d0d27e/id-preview-28394d7f--11846189-6845-4210-8a7d-7a36f088939c.lovable.app-1786807186818.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/0d252317a860801848894af690d0d27e/id-preview-28394d7f--11846189-6845-4210-8a7d-7a36f088939c.lovable.app-1786807186818.png",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const [lang, setLang] = useState<AppLanguage>("ar");

  useEffect(() => {
    loadPrefs();
    const selected = readLanguage();
    setLang(selected);
    applyLanguage(selected);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "hamoula.lang.v1") {
        const next = readLanguage();
        setLang(next);
        applyLanguage(next);
      }
    };
    window.addEventListener("storage", onStorage);
    const detachTap = attachGlobalTapSound();
    return () => {
      window.removeEventListener("storage", onStorage);
      detachTap();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <HamoulaProvider>
        <LastRouteTracker />
        <PushPrompt />
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <AuthGate>
          <Outlet />
        </AuthGate>
        <Toaster position="top-center" dir={dirOf(lang)} />
      </HamoulaProvider>
    </QueryClientProvider>
  );
}

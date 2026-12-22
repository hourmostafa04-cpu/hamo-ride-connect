import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bell, ChevronDown, LogOut, UserRound } from "lucide-react";
import { useHamoula } from "@/lib/hamoula-store";
import { useAppLanguage } from "@/lib/app-language";

export function ProfileSwitcher() {
  const { profile, account, signOut } = useHamoula();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const fr = useAppLanguage() === "fr";

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 max-w-[8rem] items-center gap-2 rounded-full bg-primary-foreground/15 py-1.5 pe-2.5 ps-1.5 text-primary-foreground sm:max-w-[12rem]"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-foreground/25 text-[11px] font-bold">
          {profile.initials}
        </span>
        <span className="min-w-0 flex-1 text-right leading-tight">
          <span className="block truncate text-xs font-bold">{profile.name}</span>
          <span className="block truncate text-[10px] opacity-90">{profile.roleLabel}</span>
        </span>
        <ChevronDown
          className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <>
          <button
            className="fixed inset-0 z-10 cursor-default"
            aria-label={fr ? "Fermer" : "إغلاق"}
            onClick={() => setOpen(false)}
          />
          <div className="absolute end-0 z-20 mt-2 w-64 overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-soft">
            <button
              onClick={() => {
                setOpen(false);
                navigate({ to: "/account" });
              }}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-right text-sm font-bold transition-colors hover:bg-primary-soft"
            >
              <UserRound className="size-4 text-primary" />
              {fr ? "Mon compte" : "حسابي"}
            </button>
            <button
              onClick={() => {
                setOpen(false);
                navigate({ to: "/settings" });
              }}
              className="flex w-full items-center gap-3 border-t border-border px-4 py-3 text-right text-sm font-bold transition-colors hover:bg-primary-soft"
            >
              <Bell className="size-4 text-primary" />
              {fr ? "Paramètres de notifications" : "إعدادات الإشعارات"}
            </button>

            <div className="border-t border-border px-4 py-3">
              {account ? (
                <>
                  <p className="text-[11px] text-muted-foreground">
                    {fr ? "Connecté avec" : "مسجل بالرقم"}{" "}
                    <span dir="ltr" className="font-bold text-foreground">
                      {account.phone}
                    </span>
                  </p>
                  <button
                    onClick={() => {
                      signOut();
                      setOpen(false);
                      navigate({ to: "/auth" });
                    }}
                    className="mt-2 flex items-center gap-2 text-xs font-bold text-destructive"
                  >
                    <LogOut className="size-4" />
                    {fr ? "Se déconnecter" : "خروج"}
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    setOpen(false);
                    navigate({ to: "/auth" });
                  }}
                  className="text-xs font-bold text-primary"
                >
                  {fr ? "Connexion par téléphone" : "دخول برقم الهاتف"}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

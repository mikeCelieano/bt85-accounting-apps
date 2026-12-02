"use client";

import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { useSession, type MyContext } from "@/lib/auth";
import { Banner } from "@/components/ui/banner";
import { cn } from "@/components/ui/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { GlobalBannersProvider, GlobalBannersRegion, useGlobalBanner } from "./global-banners";
import { NavProgress } from "./nav-progress";
import { TopBar } from "./mobile-nav";
import { useRestoreFocusAfterToggle, useShellPrefs } from "./shell-state";
import { SideNav } from "./side-nav";

function Placeholder({ children }: { children?: ReactNode }) {
  return (
    <div className={`mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-gutter pb-6 pt-[max(16px,env(safe-area-inset-top))]`}>
      {children ?? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Memuat…</span>
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
    </div>
  );
}

// The reminder only takes screen space on the page people open all day and on the page where the password is changed.
const PASSWORD_REMINDER_PATHS = ["/kas", "/akun"];

function Frame({ me, children }: { me: MyContext; children: ReactNode }) {
  const { sidebarHidden } = useShellPrefs();
  const pathname = usePathname();
  useRestoreFocusAfterToggle(sidebarHidden);
  useGlobalBanner(
    "password",
    me.password_change_recommended && PASSWORD_REMINDER_PATHS.includes(pathname.replace(/\/$/, ""))
      ? {
          tone: "warning",
          body: "Password Anda masih password awal. Ganti sekarang agar akun lebih aman.",
          action: { label: "Ganti password", href: "/akun/" },
          order: 50,
        }
      : null,
  );

  return (
    <div className={cn("min-h-dvh", !sidebarHidden && "lg:pl-64")}>
      <a
        href="#isi"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-primary focus:px-5 focus:py-3 focus:font-bold focus:text-white"
      >
        Lewati ke isi halaman
      </a>
      <SideNav me={me} />
      <TopBar me={me} />
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <div className={cn("mx-auto w-full max-w-6xl px-gutter pb-[calc(2rem+env(safe-area-inset-bottom))] pt-2 md:pt-4 lg:pt-6", sidebarHidden && "lg:max-w-none")}>
        <GlobalBannersRegion />
        <main id="isi" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}

function Guard({ children }: { children: ReactNode }) {
  const { status, me, meStatus, refresh } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedOut") router.replace("/masuk/");
  }, [status, router]);

  if (status === "signedIn" && me) return <Frame me={me}>{children}</Frame>;

  if (status === "signedIn" && meStatus === "error") {
    return (
      <Placeholder>
        <Banner
          tone="danger"
          title="Data Anda belum bisa dimuat"
          action={{ label: "Coba lagi", onClick: () => void refresh() }}
        >
          Periksa sambungan internet, lalu coba lagi.
        </Banner>
      </Placeholder>
    );
  }

  return <Placeholder />;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <GlobalBannersProvider>
      <Guard>{children}</Guard>
    </GlobalBannersProvider>
  );
}

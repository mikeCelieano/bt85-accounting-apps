"use client";

import { usePathname } from "next/navigation";
import { dismissInstallNudge, useInstallState } from "@/lib/pwa-install";
import { useGlobalBanner } from "./global-banners";

// Last in line so it never pushes the password reminder or offline notices down.
const INSTALL_BANNER_ORDER = 900;

export function InstallNudge() {
  const pathname = usePathname();
  const { platform, standalone, installed, canPrompt, nudgeDismissed } = useInstallState();
  const offered = platform !== "other" || canPrompt;
  const visible = offered && !standalone && !installed && !nudgeDismissed && !pathname.startsWith("/akun/pasang");

  useGlobalBanner(
    "install",
    visible
      ? {
          tone: "info",
          body: "Pasang BT85 di perangkat ini agar lebih cepat dibuka.",
          action: { label: "Cara memasang", href: "/akun/pasang/" },
          dismiss: { label: "Nanti saja", onClick: dismissInstallNudge },
          order: INSTALL_BANNER_ORDER,
        }
      : null,
  );

  return null;
}

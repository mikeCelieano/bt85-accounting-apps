"use client";

import { Download } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useInstallState, type InstallPlatform, type PromptResult } from "@/lib/pwa-install";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  AndroidMenuIllustration,
  BrowserBarIllustration,
  ConfirmButtonIllustration,
  IosMenuIllustration,
  SafariOpenIllustration,
  ShareToolbarIllustration,
  WindowsMenuIllustration,
} from "./illustrations";

type Step = { text: ReactNode; illustration: ReactNode };
type KnownPlatform = Exclude<InstallPlatform, "other">;

const PLATFORMS: KnownPlatform[] = ["ios", "android", "windows"];

const TITLES: Record<KnownPlatform, string> = {
  ios: "iPhone atau iPad (Safari)",
  android: "Android (Chrome)",
  windows: "Windows (Edge atau Chrome)",
};

const STEPS: Record<KnownPlatform, Step[]> = {
  ios: [
    { text: <>Buka BT85 di <strong>Safari</strong>.</>, illustration: <SafariOpenIllustration /> },
    {
      text: (
        <>
          Ketuk tombol <strong>Bagikan</strong> (kotak dengan panah ke atas) di bagian bawah layar. Di iPad, tombol ini ada di bagian atas.
        </>
      ),
      illustration: <ShareToolbarIllustration />,
    },
    {
      text: (
        <>
          Pilih <strong>Tambahkan ke Layar Utama</strong>. Jika belum kelihatan, geser daftar ke atas.
        </>
      ),
      illustration: <IosMenuIllustration />,
    },
    { text: <>Ketuk <strong>Tambah</strong> di pojok kanan atas.</>, illustration: <ConfirmButtonIllustration label="Tambah" /> },
  ],
  android: [
    { text: <>Buka BT85 di <strong>Chrome</strong>.</>, illustration: <BrowserBarIllustration /> },
    {
      text: (
        <>
          Ketuk menu <strong>⋮</strong> (tiga titik) di pojok kanan atas.
        </>
      ),
      illustration: <BrowserBarIllustration trailing="dots-vertical" />,
    },
    {
      text: (
        <>
          Pilih <strong>Instal aplikasi</strong>. Jika tidak ada, pilih <strong>Tambahkan ke layar utama</strong>.
        </>
      ),
      illustration: <AndroidMenuIllustration />,
    },
    { text: <>Ketuk <strong>Instal</strong>.</>, illustration: <ConfirmButtonIllustration label="Instal" /> },
  ],
  windows: [
    { text: <>Buka BT85 di <strong>Microsoft Edge</strong> atau <strong>Google Chrome</strong>.</>, illustration: <BrowserBarIllustration /> },
    {
      text: (
        <>
          Klik menu <strong>⋯</strong> (tiga titik) di pojok kanan atas.
        </>
      ),
      illustration: <BrowserBarIllustration trailing="dots" />,
    },
    {
      text: (
        <>
          Pilih <strong>Aplikasi</strong>, lalu <strong>Pasang situs ini sebagai aplikasi</strong>. Di Chrome, pilih <strong>Instal BT85</strong> dari menu yang sama.
        </>
      ),
      illustration: <WindowsMenuIllustration />,
    },
    { text: <>Klik <strong>Pasang</strong>.</>, illustration: <ConfirmButtonIllustration label="Pasang" /> },
  ],
};

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-3">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-nav text-base font-bold text-white"
          >
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base text-ink">
              <span className="sr-only">Langkah {index + 1}: </span>
              {step.text}
            </p>
            {step.illustration}
          </div>
        </li>
      ))}
    </ol>
  );
}

function PlatformSection({ platform, level, current }: { platform: KnownPlatform; level: 2 | 3; current: boolean }) {
  const { canPrompt, prompt, inSafari } = useInstallState();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PromptResult | null>(null);
  const Heading = level === 2 ? "h2" : "h3";
  const offerButton = current && canPrompt && platform !== "ios";

  const install = async () => {
    setBusy(true);
    setResult(await prompt());
    setBusy(false);
  };

  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-[16px] sm:p-[20px]">
      <Heading className="text-lg font-bold text-ink">{TITLES[platform]}</Heading>
      {platform === "ios" && current && !inSafari && (
        <Banner tone="warning">Anda tidak memakai Safari. Salin alamat BT85 ini, lalu buka di Safari.</Banner>
      )}
      {current && result === "dismissed" && (
        <Banner tone="info">Pemasangan tidak jadi. Anda bisa mencoba lagi dengan langkah di bawah.</Banner>
      )}
      {offerButton ? (
        <Button size="lg" fullWidth icon={Download} loading={busy} loadingLabel="Memasang…" onClick={install}>
          Pasang aplikasi
        </Button>
      ) : (
        <Steps steps={STEPS[platform]} />
      )}
    </section>
  );
}

export function InstallGuide() {
  const { platform, standalone, installed, canPrompt, prompt } = useInstallState();
  const [busy, setBusy] = useState(false);

  const note = (
    <Banner tone="info">
      Setelah terpasang, buka BT85 dari ikon di layar utama. Aplikasi akan selalu memperbarui dirinya sendiri.
    </Banner>
  );

  if (standalone || installed) {
    return (
      <div className="flex flex-col gap-4">
        <Banner tone="success">Aplikasi sudah terpasang di perangkat ini.</Banner>
        {note}
      </div>
    );
  }

  const known = platform !== "other";
  const others = PLATFORMS.filter((item) => item !== platform);

  return (
    <div className="flex flex-col gap-4">
      {!known && canPrompt && (
        <section className="flex flex-col gap-3 rounded-card border border-line bg-surface p-[16px] sm:p-[20px]">
          <h2 className="text-lg font-bold text-ink">Pasang di perangkat ini</h2>
          <Button
            size="lg"
            fullWidth
            icon={Download}
            loading={busy}
            loadingLabel="Memasang…"
            onClick={async () => {
              setBusy(true);
              await prompt();
              setBusy(false);
            }}
          >
            Pasang aplikasi
          </Button>
        </section>
      )}
      {known ? (
        <>
          <PlatformSection platform={platform} level={2} current />
          <h2 className="text-lg font-bold text-ink">Perangkat lain</h2>
          {others.map((item) => (
            <PlatformSection key={item} platform={item} level={3} current={false} />
          ))}
        </>
      ) : (
        <>
          <h2 className="text-lg font-bold text-ink">Cara memasang menurut perangkat</h2>
          {PLATFORMS.map((item) => (
            <PlatformSection key={item} platform={item} level={3} current={false} />
          ))}
        </>
      )}
      {note}
    </div>
  );
}

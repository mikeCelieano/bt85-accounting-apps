import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/features/pwa/register-service-worker";

export const metadata: Metadata = { title: "Masuk" };

export default function MasukLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <RegisterServiceWorker />
    </>
  );
}

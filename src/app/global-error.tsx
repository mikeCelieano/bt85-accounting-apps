"use client";

import { ErrorCard } from "@/components/ui/error-card";
import "./globals.css";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="id">
      <body>
        <main className="mx-auto flex min-h-dvh max-w-xl items-center p-4">
          <ErrorCard onRetry={reset} />
        </main>
      </body>
    </html>
  );
}

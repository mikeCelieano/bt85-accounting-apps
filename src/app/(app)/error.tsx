"use client";

import { ErrorCard } from "@/components/ui/error-card";

export default function AppError({ reset }: { reset: () => void }) {
  return <ErrorCard onRetry={reset} />;
}

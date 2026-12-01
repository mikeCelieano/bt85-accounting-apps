import { networkInterfaces } from "node:os";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import type { NextConfig } from "next";

function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((entry) => entry?.family === "IPv4" && !entry.internal)
    .map((entry) => entry!.address);
}

export default function config(phase: string): NextConfig {
  return {
    output: "export",
    trailingSlash: true,
    images: { unoptimized: true },
    reactStrictMode: true,
    agentRules: false,
    devIndicators: false,
    // The dev server rejects other origins by default; allow this PC's own LAN addresses so a phone on the same Wi-Fi can open it.
    allowedDevOrigins: phase === PHASE_DEVELOPMENT_SERVER ? lanAddresses() : [],
  };
}

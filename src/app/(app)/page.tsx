import type { Metadata } from "next";
import { HomeRedirect } from "@/features/entries/home-redirect";

export const metadata: Metadata = { title: "Buku Kas" };

export default function Page() {
  return <HomeRedirect />;
}

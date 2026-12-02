import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { ChangePasswordForm } from "./change-password-form";
import { DisplaySizeSection } from "./display-size-section";
import { InstallSection } from "./install-section";
import { ProfileCard } from "./profile-card";
import { SignOutSection } from "./sign-out-section";

export const metadata: Metadata = { title: "Akun Saya" };

export default function AkunPage() {
  return (
    <>
      <PageHeader title="Akun Saya" />
      <div className="flex max-w-2xl flex-col gap-4">
        <ProfileCard />
        <DisplaySizeSection />
        <ChangePasswordForm />
        <InstallSection />
        <SignOutSection />
      </div>
    </>
  );
}

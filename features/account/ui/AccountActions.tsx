"use client";

import { useEffect } from "react";
import { TwoFactorSection } from "@/features/auth";
import ChangePasswordSection from "./ChangePasswordSection";
import ProfileSection from "./ProfileSection";
import EmailSection from "./EmailSection";
import NotificationsSection from "./NotificationsSection";
import SessionsSection from "./SessionsSection";
import DangerZoneSection from "./DangerZoneSection";

export default function AccountActions({
  name,
  email,
  hasPassword = true,
  clearAddress = false,
  showEmailChangedBanner = false,
  marketingEmailsOptIn = false,
  twoFactorEnabled = false,
}: {
  name: string;
  email: string;
  hasPassword?: boolean;
  clearAddress?: boolean;
  showEmailChangedBanner?: boolean;
  marketingEmailsOptIn?: boolean | null;
  twoFactorEnabled?: boolean;
}) {
  useEffect(() => {
    if (clearAddress) window.history.replaceState({}, "", window.location.pathname);
  }, [clearAddress]);

  return (
    <div className="mt-8 space-y-8">
      <ChangePasswordSection email={email} hasPassword={hasPassword} />
      <ProfileSection name={name} />
      <EmailSection email={email} showEmailChangedBanner={showEmailChangedBanner} />
      <NotificationsSection marketingEmailsOptIn={marketingEmailsOptIn} />
      <SessionsSection />
      {hasPassword && <TwoFactorSection twoFactorEnabled={twoFactorEnabled} />}
      <DangerZoneSection hasPassword={hasPassword} />
    </div>
  );
}

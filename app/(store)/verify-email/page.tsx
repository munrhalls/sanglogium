import { Suspense } from "react";
import { VerifyEmailForm } from "@/features/auth";

export const metadata = { title: "Verify Your Email — Sang Logium" };

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Suspense>
        <VerifyEmailForm />
      </Suspense>
    </div>
  );
}

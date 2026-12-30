import { Suspense } from "react";
import { ResetPasswordForm } from "@/features/auth";

export const metadata = { title: "Reset Password — Sang Logium" };

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}

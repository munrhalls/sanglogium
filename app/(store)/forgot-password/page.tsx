import { Suspense } from "react";
import { ForgotPasswordForm } from "@/features/auth";

export const metadata = { title: "Forgot Password — Sang Logium" };

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Suspense>
        <ForgotPasswordForm />
      </Suspense>
    </div>
  );
}

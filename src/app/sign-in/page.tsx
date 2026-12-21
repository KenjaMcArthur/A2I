import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-900 via-navy-800 to-navy-700 px-6">
      <div className="w-full max-w-md rounded-card bg-card p-8 shadow-xl">
        <div className="text-[28px] font-bold tracking-tight text-navy-900">
          A2<span className="text-teal-600">IK</span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">Acquisition &amp; Integration Intelligence. Proof of concept with synthetic data only.</p>
        <h1 className="mt-6 text-xl font-semibold text-ink">Sign in</h1>
        <SignInForm />
      </div>
    </div>
  );
}

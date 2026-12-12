"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import AuthGuard from "@/components/auth/AuthGuard";
import { useAuth } from "@/components/auth/AuthProvider";
import { ApiError } from "@/lib/api";

const DEMO_EMAIL = "demo@route53.local";
const DEMO_PASSWORD = "demo123";

function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = "Email is required.";
    }
    if (!password) {
      nextErrors.password = "Password is required.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          setFormError(error.detail || "Invalid email or password");
        } else if (error.status === 0) {
          setFormError(error.detail);
        } else {
          setFormError(error.detail || "Login failed. Please try again.");
        }
      } else {
        setFormError("Login failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-aws-page px-4 py-10">
      <div className="w-full max-w-md border border-aws-sidebar-border bg-aws-content shadow-sm">
        <div className="border-b border-aws-sidebar-border bg-aws-squid-ink px-5 py-4 text-white">
          <p className="text-xs uppercase tracking-[0.14em] text-aws-header-text">
            AWS
          </p>
          <h1 className="mt-1 text-lg font-semibold">Sign in to Route 53</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5" noValidate>
          <div className="rounded border border-aws-sidebar-border bg-aws-page px-3 py-3 text-xs leading-5 text-aws-text-secondary">
            <p className="font-semibold text-aws-text">Demo credentials</p>
            <p className="mt-1">
              Email: <span className="font-mono text-aws-text">{DEMO_EMAIL}</span>
            </p>
            <p>
              Password:{" "}
              <span className="font-mono text-aws-text">{DEMO_PASSWORD}</span>
            </p>
          </div>

          <div>
            <label
              htmlFor="email"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange"
            />
            {fieldErrors.email ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1 block text-sm font-medium text-aws-text"
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full border border-aws-sidebar-border bg-aws-content px-3 py-2 text-sm text-aws-text outline-none focus:border-aws-orange"
            />
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-aws-danger-text">{fieldErrors.password}</p>
            ) : null}
          </div>

          {formError ? (
            <div className="border border-aws-danger-border bg-aws-danger-bg px-3 py-2 text-sm text-aws-danger-text">
              {formError}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center bg-aws-orange px-3 py-2 text-sm font-semibold text-aws-squid-ink hover:bg-aws-orange-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AuthGuard mode="requireGuest">
      <LoginForm />
    </AuthGuard>
  );
}

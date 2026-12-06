"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { LoginInputSchema, type LoginInput } from "@/lib/schemas/inventory";

export default function LoginPage() {
  const router = useRouter();
  const { token, login } = useAuth();
  const [submitError, setSubmitError] = useState<unknown>(null);

  useEffect(() => {
    if (token) {
      router.replace("/");
    }
  }, [token, router]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginInputSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: LoginInput) => {
    setSubmitError(null);
    try {
      await login(values);
    } catch (err) {
      setSubmitError(err);
    }
  };

  const fillDemo = (email: string, password: string) => {
    setValue("email", email, { shouldValidate: true });
    setValue("password", password, { shouldValidate: true });
    setSubmitError(null);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-indigo-600 text-xs font-mono-tabular text-white">
            SF
          </span>
          <h1 className="text-lg font-semibold text-[var(--text-primary)]">
            Sign in to StockFlow Console
          </h1>
        </div>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Authenticate with your warehouse operator account to manage inventory, orders, and demand
          forecasts.
        </p>

        {submitError ? (
          <div className="mt-4">
            <ErrorBanner error={submitError} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[var(--text-primary)]">
              Work Email
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="admin@stockflow.dev"
              className="mt-1"
              {...register("email")}
            />
            {errors.email ? (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.email.message}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Password
            </label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              className="mt-1"
              {...register("password")}
            />
            {errors.password ? (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          <Button type="submit" loading={isSubmitting} className="w-full">
            Sign in
          </Button>
        </form>

        <div className="mt-5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Local seed demo credentials (RBAC preview)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fillDemo("admin@stockflow.dev", "admin123456")}
            >
              Fill Admin Demo
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fillDemo("staff@stockflow.dev", "staff123456")}
            >
              Fill Staff Demo
            </Button>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          Need a staff account?{" "}
          <Link
            href="/register"
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Register staff access
          </Link>
        </p>
      </div>
    </main>
  );
}

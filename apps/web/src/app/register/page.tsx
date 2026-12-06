"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { RegisterInputSchema, type RegisterInput } from "@/lib/schemas/inventory";

export default function RegisterPage() {
  const router = useRouter();
  const { register: registerAccount } = useAuth();
  const [submitError, setSubmitError] = useState<unknown>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(RegisterInputSchema),
    defaultValues: { full_name: "", email: "", password: "" },
  });

  const onSubmit = async (values: RegisterInput) => {
    setSubmitError(null);
    try {
      await registerAccount(values);
      toast.success("Staff account created. Please sign in.");
      router.push("/login");
    } catch (err) {
      setSubmitError(err);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] px-4 py-10">
      <div className="w-full max-w-md rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">
          Create Staff Operator Account
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Self-registered accounts are assigned the <code className="font-mono-tabular">staff</code>{" "}
          role automatically.
        </p>

        {submitError ? (
          <div className="mt-4">
            <ErrorBanner error={submitError} />
          </div>
        ) : null}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-5 space-y-4" noValidate>
          <div>
            <label
              htmlFor="full_name"
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Full Name
            </label>
            <Input
              id="full_name"
              type="text"
              placeholder="Budi Santoso"
              className="mt-1"
              {...register("full_name")}
            />
            {errors.full_name ? (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                {errors.full_name.message}
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[var(--text-primary)]">
              Work Email
            </label>
            <Input
              id="email"
              type="email"
              placeholder="staff.baru@stockflow.dev"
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
              Password (minimum 8 characters)
            </label>
            <Input
              id="password"
              type="password"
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
            Register Staff Account
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

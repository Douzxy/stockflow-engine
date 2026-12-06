"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ErrorBanner } from "@/components/ui/error-banner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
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
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-teal-700 text-xs font-mono-tabular text-white dark:bg-teal-600">
              SF
            </span>
            <CardTitle className="text-lg">Sign in to StockFlow Console</CardTitle>
          </div>
          <CardDescription>
            Authenticate with your warehouse operator account to manage inventory, orders, and
            demand forecasts.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {submitError ? <ErrorBanner error={submitError} /> : null}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email">Work Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="admin@stockflow.dev"
                {...register("email")}
              />
              {errors.email ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">{errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                {...register("password")}
              />
              {errors.password ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" loading={isSubmitting} className="w-full">
              Sign in
            </Button>
          </form>

          <Separator />

          <div className="rounded-md border border-border bg-background p-3">
            <p className="text-xs font-medium text-muted-foreground">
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
        </CardContent>

        <CardFooter className="justify-center">
          <p className="text-xs text-muted-foreground">
            Need a staff account?{" "}
            <Link
              href="/register"
              className="font-medium text-primary hover:underline"
            >
              Register staff access
            </Link>
          </p>
        </CardFooter>
      </Card>
    </main>
  );
}

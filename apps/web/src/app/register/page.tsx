"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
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
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-lg">Create Staff Operator Account</CardTitle>
          <CardDescription>
            Self-registered accounts are assigned the <code className="font-mono-tabular">staff</code>{" "}
            role automatically.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {submitError ? <ErrorBanner error={submitError} /> : null}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="full_name">Full Name</Label>
              <Input id="full_name" type="text" placeholder="Budi Santoso" {...register("full_name")} />
              {errors.full_name ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {errors.full_name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Work Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="staff.baru@stockflow.dev"
                {...register("email")}
              />
              {errors.email ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">{errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password (minimum 8 characters)</Label>
              <Input id="password" type="password" placeholder="••••••••" {...register("password")} />
              {errors.password ? (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {errors.password.message}
                </p>
              ) : null}
            </div>

            <Button type="submit" loading={isSubmitting} className="w-full">
              Register Staff Account
            </Button>
          </form>
        </CardContent>

        <CardFooter className="justify-center">
          <p className="text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </CardFooter>
      </Card>
    </main>
  );
}

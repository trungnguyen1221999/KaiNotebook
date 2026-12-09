"use client";

import { useActionState, useState, startTransition } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CircleCheck, Mail } from "lucide-react";
import { z } from "zod";

import { signInAction, type SignInState } from "@/app/(auth)/actions";
import { GoogleButton } from "@/components/auth/google-button";
import { OrDivider } from "@/components/auth/or-divider";
import { PasswordInput } from "@/components/auth/password-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { signInSchema } from "@/lib/auth/validation";

type Errors = SignInState["fieldErrors"];

export function SignInForm({
  next,
  initialError,
  notice,
}: {
  next?: string;
  initialError?: string;
  notice?: string;
}) {
  const [state, formAction, pending] = useActionState(signInAction, { status: "idle" } as SignInState);
  const [values, setValues] = useState({ email: "", password: "" });
  const [clientErrors, setClientErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState(false);

  const errors: Errors = { ...state.fieldErrors, ...clientErrors };
  const formMessage = state.message ?? (submitted ? undefined : initialError);

  function update(field: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    if (clientErrors?.[field]) setClientErrors((e) => ({ ...e, [field]: undefined }));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitted(true);
    const parsed = signInSchema.safeParse(values);
    if (!parsed.success) {
      setClientErrors(z.flattenError(parsed.error).fieldErrors);
      return;
    }
    setClientErrors({});
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="text-sm text-muted-foreground">Sign in to pick up where you left off.</p>
      </div>

      <GoogleButton next={next} />
      <OrDivider />

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {next && <input type="hidden" name="next" value={next} />}

        {notice && !formMessage && (
          <Alert className="border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400">
            <CircleCheck />
            <AlertDescription className="text-current">{notice}</AlertDescription>
          </Alert>
        )}

        {formMessage && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{formMessage}</AlertDescription>
          </Alert>
        )}

        <FieldGroup>
          <Field data-invalid={!!errors?.email}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <InputGroup className="h-10">
              <InputGroupAddon>
                <Mail />
              </InputGroupAddon>
              <InputGroupInput
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={values.email}
                onChange={(e) => update("email", e.target.value)}
                aria-invalid={!!errors?.email}
                aria-describedby={errors?.email ? "email-error" : undefined}
                autoFocus
              />
            </InputGroup>
            <FieldError id="email-error">{errors?.email?.[0]}</FieldError>
          </Field>

          <Field data-invalid={!!errors?.password}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={values.password}
              onChange={(e) => update("password", e.target.value)}
              aria-invalid={!!errors?.password}
              aria-describedby={errors?.password ? "password-error" : undefined}
            />
            <FieldError id="password-error">{errors?.password?.[0]}</FieldError>
          </Field>
        </FieldGroup>

        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? (
            <>
              <Spinner /> Signing in…
            </>
          ) : (
            <>
              Sign in <ArrowRight data-icon="inline-end" />
            </>
          )}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        New to Kai NoteBook?{" "}
        <Link
          href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}

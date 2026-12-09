"use client";

import { useActionState, useState, startTransition } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Check, MailCheck, Mail, UserRound } from "lucide-react";
import { z } from "zod";

import { signUpAction, type SignUpState } from "@/app/(auth)/actions";
import { GoogleButton } from "@/components/auth/google-button";
import { OrDivider } from "@/components/auth/or-divider";
import { PasswordInput } from "@/components/auth/password-input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { passwordStrength, signUpSchema } from "@/lib/auth/validation";
import { cn } from "@/lib/utils";

type Errors = SignUpState["fieldErrors"];

const strengthLabels = ["Too weak", "Weak", "Fair", "Good", "Strong"] as const;
const strengthColors = [
  "bg-destructive",
  "bg-destructive",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-emerald-600",
] as const;

export function SignUpForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(signUpAction, { status: "idle" } as SignUpState);
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [clientErrors, setClientErrors] = useState<Errors>({});

  const errors: Errors = { ...state.fieldErrors, ...clientErrors };
  const strength = passwordStrength(values.password);
  const requirements = [
    { ok: values.password.length >= 8, label: "8+ characters" },
    { ok: /[a-zA-Z]/.test(values.password), label: "A letter" },
    { ok: /[0-9]/.test(values.password), label: "A number" },
  ];

  function update(field: keyof typeof values, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    if (clientErrors?.[field]) setClientErrors((e) => ({ ...e, [field]: undefined }));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = signUpSchema.safeParse(values);
    if (!parsed.success) {
      setClientErrors(z.flattenError(parsed.error).fieldErrors);
      return;
    }
    setClientErrors({});
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  if (state.status === "success") {
    return (
      <div className="space-y-6 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600">
          <MailCheck className="size-7" />
        </span>
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Check your inbox</h1>
          <p className="text-sm text-muted-foreground">{state.message}</p>
        </div>
        <Link href="/sign-in" className={cn(buttonVariants({ size: "lg" }), "h-10 w-full")}>
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
        <p className="text-sm text-muted-foreground">Start building your AI-powered notebooks in seconds.</p>
      </div>

      <GoogleButton next={next} label="Sign up with Google" />
      <OrDivider />

      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {next && <input type="hidden" name="next" value={next} />}

        {state.message && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertTitle>Couldn&apos;t create account</AlertTitle>
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        )}

        <FieldGroup>
          <Field data-invalid={!!errors?.name}>
            <FieldLabel htmlFor="name">Full name</FieldLabel>
            <InputGroup className="h-10">
              <InputGroupAddon>
                <UserRound />
              </InputGroupAddon>
              <InputGroupInput
                id="name"
                name="name"
                autoComplete="name"
                placeholder="Ada Lovelace"
                value={values.name}
                onChange={(e) => update("name", e.target.value)}
                aria-invalid={!!errors?.name}
                aria-describedby={errors?.name ? "name-error" : undefined}
                autoFocus
              />
            </InputGroup>
            <FieldError id="name-error">{errors?.name?.[0]}</FieldError>
          </Field>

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
              />
            </InputGroup>
            <FieldError id="email-error">{errors?.email?.[0]}</FieldError>
          </Field>

          <Field data-invalid={!!errors?.password}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={values.password}
              onChange={(e) => update("password", e.target.value)}
              aria-invalid={!!errors?.password}
              aria-describedby="password-hint"
            />
            <div id="password-hint" className="space-y-2" aria-live="polite">
              <div className="flex items-center gap-2">
                <div className="grid flex-1 grid-cols-4 gap-1">
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-1 rounded-full bg-muted transition-colors",
                        values.password && i < Math.max(strength, 1) && strengthColors[strength],
                      )}
                    />
                  ))}
                </div>
                {values.password && (
                  <span className="w-14 text-right text-xs text-muted-foreground">
                    {strengthLabels[strength]}
                  </span>
                )}
              </div>
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {requirements.map((r) => (
                  <li
                    key={r.label}
                    className={cn(
                      "flex items-center gap-1 transition-colors",
                      r.ok ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                    )}
                  >
                    <Check className={cn("size-3", !r.ok && "opacity-40")} />
                    {r.label}
                  </li>
                ))}
              </ul>
            </div>
            <FieldError>{errors?.password?.[0]}</FieldError>
          </Field>
        </FieldGroup>

        <Button type="submit" size="lg" className="h-10 w-full" disabled={pending}>
          {pending ? (
            <>
              <Spinner /> Creating account…
            </>
          ) : (
            <>
              Create account <ArrowRight data-icon="inline-end" />
            </>
          )}
        </Button>

      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"}
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

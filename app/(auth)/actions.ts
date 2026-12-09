"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  AuthApiError,
  signInWithEmail,
  signOutSession,
  signUpWithEmail,
} from "@/lib/auth/cloudhike";
import { safeRedirect } from "@/lib/auth/constants";
import {
  clearSessionCookie,
  getSessionToken,
  setSessionCookie,
  syncUser,
} from "@/lib/auth/session";
import {
  signInSchema,
  signUpSchema,
  type AuthFormState,
} from "@/lib/auth/validation";

export type SignInState = AuthFormState<"email" | "password">;
export type SignUpState = AuthFormState<"name" | "email" | "password">;

export async function signInAction(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { status: "error", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  try {
    const { token, user } = await signInWithEmail(parsed.data);
    await setSessionCookie(token);
    await syncUser(user, "email");
  } catch (err) {
    if (err instanceof AuthApiError) {
      if (err.status === 403) {
        return {
          status: "error",
          message: "Please verify your email first. Check your inbox for the verification link.",
        };
      }
      if (err.status >= 500) {
        return { status: "error", message: "Sign-in is temporarily unavailable. Please try again." };
      }
      // Generic message so we don't reveal whether an account exists.
      return { status: "error", message: "Invalid email or password." };
    }
    console.error("signInAction failed", err);
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  redirect(safeRedirect(formData.get("next") as string | null));
}

export async function signUpAction(_prev: SignUpState, formData: FormData): Promise<SignUpState> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { status: "error", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }

  let signedIn = false;
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
    const { token, user } = await signUpWithEmail({
      ...parsed.data,
      ...(appUrl ? { callbackURL: `${appUrl}/sign-in?verified=1` } : {}),
    });
    await syncUser({ ...user, name: user.name ?? parsed.data.name }, "email", {
      verified: Boolean(token),
    });
    if (token) {
      await setSessionCookie(token);
      signedIn = true;
    }
  } catch (err) {
    if (err instanceof AuthApiError) {
      if (err.status === 400 || err.status === 409 || err.status === 422) {
        const exists = /exist|already|taken|registered/i.test(err.message);
        return exists
          ? {
              status: "error",
              fieldErrors: { email: ["An account with this email already exists."] },
            }
          : { status: "error", message: err.message };
      }
      if (err.status >= 500) {
        return { status: "error", message: "Sign-up is temporarily unavailable. Please try again." };
      }
      return { status: "error", message: err.message };
    }
    console.error("signUpAction failed", err);
    return { status: "error", message: "Something went wrong. Please try again." };
  }

  if (!signedIn) {
    // Email verification is enabled: no session until the link is opened.
    return {
      status: "success",
      message: "Account created! Check your inbox for a verification link, then sign in.",
    };
  }

  redirect(safeRedirect(formData.get("next") as string | null));
}

export async function signOutAction() {
  const token = await getSessionToken();
  if (token) await signOutSession(token);
  await clearSessionCookie();
  // Sign-in isn't required: dropping the session just returns to browsing as a guest.
  redirect("/dashboard");
}

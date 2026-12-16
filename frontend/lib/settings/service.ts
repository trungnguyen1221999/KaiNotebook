import "server-only";

import { backendApi } from "@/lib/notebooks/api";

/** The signed-in user's own account, owned by the .NET backend (`/api/users/me`). */
export type Me = {
  id: string;
  accountType: "Google" | "Guest";
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  createdAt: string;
  notifyOnShare: boolean;
  notifyOnTaskRun: boolean;
  /** Read from the database by the backend, so it is right even when the session token is older than a role change. */
  isAdmin: boolean;
  /** The admin demo's throwaway account: it sees the admin site with emails and keys hidden, and can't act on other people's accounts. */
  isDemo: boolean;
};

export async function getMe(): Promise<Me> {
  return (await backendApi("/api/users/me")).json();
}

export async function updateNotifications(changes: Partial<Pick<Me, "notifyOnShare" | "notifyOnTaskRun">>): Promise<Me> {
  return (await backendApi("/api/users/me/notifications", { method: "PATCH", body: JSON.stringify(changes) })).json();
}

/** Permanently deletes the account and everything in it. */
export async function deleteAccount(): Promise<void> {
  await backendApi("/api/users/me", { method: "DELETE" });
}

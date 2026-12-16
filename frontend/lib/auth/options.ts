import "server-only";

import { backendUrl } from "@/lib/auth/constants";

export type AuthOptions = {
  /** Whether the "Explore the admin demo" button works on this server. */
  adminDemo: boolean;
  /** How many hours a demo account lives before it and what it made are deleted. */
  adminDemoHours: number;
};

/** What the sign-in pages may offer. Falls back to nothing extra if the backend can't be reached. */
export async function getAuthOptions(): Promise<AuthOptions> {
  try {
    const res = await fetch(backendUrl("/api/auth/options"), { next: { revalidate: 60 } });
    return res.ok ? ((await res.json()) as AuthOptions) : { adminDemo: false, adminDemoHours: 0 };
  } catch (err) {
    console.error("getAuthOptions failed", err);
    return { adminDemo: false, adminDemoHours: 0 };
  }
}

import "server-only";

import { platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Jobs credentials that must have signed a request to our Jobs endpoints.
 * Everyone's tasks run on the platform's Jobs service now, so `?owner=` (kept
 * for older signed URLs) no longer resolves to anything of its own.
 */
export async function jobsCredsForOwner(owner: string | undefined): Promise<JobsCreds | null> {
  if (!owner) return platformJobs();
  return UUID.test(owner) ? platformJobs() : null;
}

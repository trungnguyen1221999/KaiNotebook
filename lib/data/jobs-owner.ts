import "server-only";

import { platformJobs, type JobsCreds } from "@/lib/scheduler/jobs";
import { storeFor } from "@/lib/data/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Jobs credentials that must have signed a request to our Jobs endpoints:
 * the platform's, or (for `?owner=<userId>`) those of that user's own backend.
 * Null when there are none, so the signature check fails.
 */
export async function jobsCredsForOwner(owner: string | undefined): Promise<JobsCreds | null> {
  if (!owner) return platformJobs();
  if (!UUID.test(owner)) return null;
  try {
    const store = await storeFor(owner);
    return store.own ? store.jobs : null;
  } catch {
    return null;
  }
}

/** Shared by the server and the Connect dialog. */

export type ServiceKey = "ai" | "postgres" | "storage" | "jobs" | "email" | "browser";

export type ServiceState =
  | "ready"
  | "provisioning"
  | "failed"
  | "sleeping"
  | "paused"
  /** Not deployed yet; the app deploys it on setup. */
  | "not_deployed"
  /** Needs something only the user can do (a key from another site, a policy to accept). */
  | "needs_action";

export type ServiceStatus = { key: ServiceKey; state: ServiceState; detail: string | null };

/** Where the user's notebooks are stored. "failed": a move stopped; everything is still on the platform. */
export type DataLocation = "platform" | "moving" | "own" | "failed";

export type BackendStatus =
  | { configured: false }
  | { configured: true; connected: false; revoked: boolean }
  | {
      configured: true;
      connected: true;
      project: { id: string; name: string; dashboardUrl: string | null } | null;
      services: ServiceStatus[];
      data: MoveStatus;
      /** CloudHike access was removed while data lives there: it still works, but can't be managed. */
      needsReconnect: boolean;
      error: string | null;
    };

/**
 * Services that must be ready before notebooks can move to the user's backend.
 * Jobs isn't needed: schedules attach as soon as it's ready.
 */
export const MOVE_NEEDS = ["postgres", "storage"] as const;

/** The move's progress, polled cheaply (no CloudHike calls) while it runs. */
export type MoveStatus = { location: DataLocation; progress: string | null; error: string | null };

/** What the header button shows without calling CloudHike. */
export type BackendSummary = {
  configured: boolean;
  connected: boolean;
  hasProject: boolean;
  dataOnBackend: boolean;
  /** Connected with a project, but the notebooks haven't moved yet (and no move failed). */
  movePending: boolean;
};

/** Services deployed into the user's project on setup. Email waits for policy consent. */
export const DEFAULT_SERVICES = ["postgres", "storage", "jobs", "ai"] as const;

export const EMAIL_POLICY_URL = "https://cloudhike.dev/legal/email-policy";
export const BROWSERBASE_KEYS_URL = "https://www.browserbase.com/settings";

/** What the backend sends on a user's own channel (`/hubs/me`). */
export type UserEvent = {
  at: string;
  kind: "TaskRun" | "NotebookShared" | "PlanChanged";
  message: string;
  /** Where in the app to go to see it; may be missing. */
  path: string | null;
};

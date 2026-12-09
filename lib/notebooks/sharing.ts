/** Sharing vocabulary shared by the server and the share dialog. */

/** What an invited person may do. */
export const SHARE_ROLES = ["view", "edit"] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];

/** What anyone signed in with the link may do. */
export const LINK_ACCESS = ["restricted", "view", "edit"] as const;
export type LinkAccess = (typeof LINK_ACCESS)[number];

/** The signed-in user's access to a notebook. */
export type NotebookRole = "owner" | ShareRole;

export const isShareRole = (v: string): v is ShareRole => (SHARE_ROLES as readonly string[]).includes(v);
export const isLinkAccess = (v: string): v is LinkAccess => (LINK_ACCESS as readonly string[]).includes(v);

export const ROLE_LABELS: Record<ShareRole, string> = { view: "Can view", edit: "Can edit" };

export type SharePerson = { email: string; role: ShareRole; name: string | null; image: string | null };

export type ShareSettings = {
  linkAccess: LinkAccess;
  owner: { email: string; name: string | null; image: string | null };
  people: SharePerson[];
};

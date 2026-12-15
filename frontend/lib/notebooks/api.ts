import "server-only";

import { backendUrl } from "@/lib/auth/constants";
import { getSessionToken } from "@/lib/auth/session";
import { isCover, type NotebookCover } from "@/lib/notebooks/covers";
import type { PageSlot } from "@/lib/notebooks/elements";
import { isLinkAccess, isShareRole, type LinkAccess, type NotebookRole, type ShareRole } from "@/lib/notebooks/sharing";
import { isCustomKey, customIdOf, customKey, isTemplate, type TemplateKey, type CustomTemplate } from "@/lib/notebooks/templates";

/**
 * The .NET backend's notebook enums are C# PascalCase member names
 * ("ContentPlan", "Indigo", "View"); this app's own catalogs use kebab-case/lowercase
 * keys ("content-plan", "indigo", "view") for UI labels, icons, etc. These convert
 * between the two at the API boundary so neither side needs to change.
 */
const toPascalCase = (kebab: string) => kebab.split("-").map((s) => s[0]!.toUpperCase() + s.slice(1)).join("");
const fromPascalCase = (pascal: string) => pascal.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/** The backend's two fields for a template: the built-in one (`Blank` for an admin-made one) and the admin-made one's id, if any. */
export const toApiTemplate = (key: TemplateKey): { template: string; customTemplateId: string | null } =>
  isCustomKey(key) ? { template: "Blank", customTemplateId: customIdOf(key) } : { template: toPascalCase(key), customTemplateId: null };

/** The template key from the backend's two fields: the admin-made one if there is one, otherwise the built-in one. */
export const fromApiTemplate = (value: string, customTemplateId?: string | null): TemplateKey => {
  if (customTemplateId) return customKey(customTemplateId);
  const key = fromPascalCase(value);
  return isTemplate(key) ? key : "blank";
};

export const toApiCover = (cover: NotebookCover): string => toPascalCase(cover);
export const fromApiCover = (value: string): NotebookCover => {
  const key = fromPascalCase(value);
  return isCover(key) ? key : "indigo";
};

export const toApiShareRole = (role: ShareRole): string => toPascalCase(role);
export const fromApiShareRole = (value: string): ShareRole => {
  const key = fromPascalCase(value);
  return isShareRole(key) ? key : "view";
};

export const toApiLinkAccess = (access: LinkAccess): string => toPascalCase(access);
export const fromApiLinkAccess = (value: string): LinkAccess => {
  const key = fromPascalCase(value);
  return isLinkAccess(key) ? key : "restricted";
};

/** The signed-in user's access to a notebook, as the backend's `NotebookRole` enum names it. */
export const fromApiRole = (value: string): NotebookRole => {
  const key = fromPascalCase(value);
  return key === "owner" || key === "edit" || key === "view" ? key : "view";
};

/** The `NotebookDto` shape returned by the .NET backend's `/api/notebooks` endpoints. */
export type NotebookApiDto = {
  id: string;
  title: string;
  emoji: string;
  cover: { preset: string; customImageKey: string | null };
  template: string;
  /** An admin-made template that is the default for new pages, if the notebook uses one. */
  customTemplateId: string | null;
  linkAccess: string;
  updatedAt: string;
  /** A short-lived signed URL for the custom cover image, when there is one. */
  coverImageUrl: string | null;
};

/** Where to upload a file (the browser PUTs straight to storage), and the key to keep afterwards. */
export type UploadTicketApiDto = { key: string; url: string; contentType: string };

/** A readable stored file: a signed URL, plus size and type when asked for. */
export type AssetApiDto = { url: string; size: number | null; contentType: string | null };

/** One printed area of a page's template that the user changed (see the backend's `TemplateSlot`). */
export type TemplateSlotApiDto = { label: string | null; hidden: boolean; offsetX: number; offsetY: number };

/** The `PageDto`/`ElementDto`/`NotebookContentDto` shapes returned by `GET /api/notebooks/{id}/content`. */
export type PageApiDto = { id: string; position: number; template: string; customTemplateId: string | null; slots: Record<string, TemplateSlotApiDto> };
export type ElementApiDto = {
  id: string;
  pageId: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  dataJson: string;
};
export type NotebookContentApiDto = { pages: PageApiDto[]; elements: ElementApiDto[]; customTemplates: CustomTemplate[] };

/** The backend's template edits as the workspace keeps them: only what differs from the template's default. */
export function fromApiSlots(slots: PageApiDto["slots"] | undefined): Record<string, PageSlot> | undefined {
  const entries = Object.entries(slots ?? {}).map(([key, s]): [string, PageSlot] => [
    key,
    { ...(s.label !== null ? { label: s.label } : {}), ...(s.hidden ? { hidden: true } : {}), ...(s.offsetX ? { x: s.offsetX } : {}), ...(s.offsetY ? { y: s.offsetY } : {}) },
  ]);
  return entries.length ? Object.fromEntries(entries) : undefined;
}

/** The body of a failed backend response: a bare JSON string (`Result.Error`), a problem+json object (`detail`), or empty for a 403/204. */
async function backendErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return fallback;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "string") return parsed;
    if (parsed && typeof parsed === "object" && "detail" in parsed && typeof parsed.detail === "string") return parsed.detail;
    return fallback;
  } catch {
    return fallback;
  }
}

export class BackendApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Calls the .NET backend with the signed-in user's JWT attached. Throws
 * `BackendApiError` with a message safe to show the user on a non-2xx response.
 */
export async function backendApi(path: string, init?: RequestInit): Promise<Response> {
  const token = await getSessionToken();
  const headers = new Headers(init?.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("content-type")) headers.set("content-type", "application/json");

  const res = await fetch(backendUrl(path), { ...init, headers, cache: "no-store" });
  if (!res.ok) {
    const fallback =
      res.status === 404
        ? "Notebook not found."
        : res.status === 403
          ? "You don't have permission to do that."
          : "Something went wrong. Please try again.";
    throw new BackendApiError(await backendErrorMessage(res, fallback), res.status);
  }
  return res;
}

/** Like `backendApi`, but a 404 or 403 resolves to `null` instead of throwing — for reads where "not found / no access" is a normal outcome. Other failures (backend down, 5xx) still throw so they aren't mistaken for a missing notebook. */
export async function backendApiOrNull(path: string, init?: RequestInit): Promise<Response | null> {
  try {
    return await backendApi(path, init);
  } catch (err) {
    if (err instanceof BackendApiError && (err.status === 404 || err.status === 403)) return null;
    throw err;
  }
}

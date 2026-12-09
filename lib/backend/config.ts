import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * "Connect to CloudHike": users link their own CloudHike.dev workspace, and this
 * app provisions their backend there. Docs: https://cloudhike.dev/docs/md/connect
 *
 * Register the app in CloudHike → Settings → API & apps → Developer apps with the
 * callback URL `${NEXT_PUBLIC_APP_URL}/api/cloudhike/callback`.
 */

export const CLOUDHIKE_ORIGIN = (process.env.CLOUDHIKE_URL || "https://cloudhike.dev").trim().replace(/\/+$/, "");
export const STATE_COOKIE = "cloudhike_connect_state";

export function connectConfig() {
  const clientId = process.env.CLOUDHIKE_CLIENT_ID?.trim();
  const clientSecret = process.env.CLOUDHIKE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export const connectEnabled = () => connectConfig() !== null;

export function appOrigin() {
  return (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").trim().replace(/\/+$/, "");
}

export const redirectUri = () => `${appOrigin()}/api/cloudhike/callback`;

/* -------------------------------------------------------------------------- */
/* Secrets at rest (AES-256-GCM)                                              */
/* -------------------------------------------------------------------------- */

/**
 * `CONNECT_ENCRYPTION_KEY` if set, otherwise derived from the client secret.
 * Changing it makes stored tokens unreadable; users then simply connect again.
 */
function key() {
  const source = process.env.CONNECT_ENCRYPTION_KEY?.trim() || connectConfig()?.clientSecret;
  if (!source) throw new Error("CLOUDHIKE_CLIENT_SECRET (or CONNECT_ENCRYPTION_KEY) must be set.");
  return createHash("sha256").update(`agentic-notebook:connect:${source}`).digest();
}

export function seal(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** The plain value, or null when it can't be decrypted (e.g. the key changed). */
export function unseal(sealed: string): string | null {
  const [v, iv, tag, data] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

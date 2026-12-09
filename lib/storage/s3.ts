import "server-only";

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * CloudHike Storage (S3-compatible, private bucket).
 * Docs: https://cloudhike.dev/docs/md/storage
 *
 * Server only: access keys must never reach the browser. Browsers upload
 * with presigned PUT URLs and read with presigned GET URLs made here.
 *
 * Every function takes a `Bucket` target: the platform's (from .env) or the
 * bucket on a user's own CloudHike backend (see lib/data/store.ts).
 */

export type Bucket = { client: S3Client; name: string };

type S3Env = {
  S3_ENDPOINT?: string;
  S3_REGION?: string;
  S3_BUCKET?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_SECRET_ACCESS_KEY?: string;
};

const clients = new Map<string, S3Client>();

/** A bucket from S3_* variables, or null when any is missing. */
export function bucketFromEnv(env: S3Env): Bucket | null {
  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = env;
  if (!S3_ENDPOINT || !S3_REGION || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) return null;
  const id = `${S3_ENDPOINT}|${S3_ACCESS_KEY_ID}`;
  let client = clients.get(id);
  if (!client) {
    client = new S3Client({
      endpoint: S3_ENDPOINT,
      region: S3_REGION,
      forcePathStyle: true,
      // Without this, presigned browser uploads carry a checksum and fail.
      requestChecksumCalculation: "WHEN_REQUIRED",
      credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
    });
    clients.set(id, client);
  }
  return { client, name: S3_BUCKET };
}

/** The platform's bucket, from this server's .env. */
export function platformBucket(): Bucket {
  const bucket = bucketFromEnv(process.env as S3Env);
  if (!bucket) throw new Error("S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY must be set.");
  return bucket;
}

/** A short-lived URL the browser can PUT a file to. */
export function presignUpload(bucket: Bucket, key: string, contentType: string, expiresIn = 600) {
  return getSignedUrl(bucket.client, new PutObjectCommand({ Bucket: bucket.name, Key: key, ContentType: contentType }), { expiresIn });
}

/**
 * A short-lived URL for reading a private object. Pass `downloadName` to make
 * the browser save the file under that name instead of displaying it.
 */
export function presignDownload(bucket: Bucket, key: string, expiresIn = 3600, downloadName?: string) {
  const disposition = downloadName
    ? `attachment; filename="${downloadName.replace(/["\\\r\n]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(downloadName)}`
    : undefined;
  return getSignedUrl(
    bucket.client,
    new GetObjectCommand({ Bucket: bucket.name, Key: key, ResponseContentDisposition: disposition }),
    { expiresIn },
  );
}

/** Size and type of an object, or null when it does not exist. */
export async function headObject(bucket: Bucket, key: string) {
  try {
    const res = await bucket.client.send(new HeadObjectCommand({ Bucket: bucket.name, Key: key }));
    return { size: res.ContentLength ?? 0, contentType: res.ContentType ?? "" };
  } catch (err) {
    const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (err as Error).name === "NotFound") return null;
    throw err;
  }
}

export async function deleteObject(bucket: Bucket, key: string) {
  await bucket.client.send(new DeleteObjectCommand({ Bucket: bucket.name, Key: key }));
}

/** Every object key under `prefix`. */
export async function listKeys(bucket: Bucket, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await bucket.client.send(new ListObjectsV2Command({ Bucket: bucket.name, Prefix: prefix, ContinuationToken: token }));
    for (const o of res.Contents ?? []) if (o.Key) keys.push(o.Key);
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

/** Copies one object between buckets (possibly on different services). */
export async function copyObject(from: Bucket, to: Bucket, key: string) {
  const res = await from.client.send(new GetObjectCommand({ Bucket: from.name, Key: key }));
  const body = await res.Body?.transformToByteArray();
  if (!body) throw new Error(`Couldn't read ${key}.`);
  await to.client.send(
    new PutObjectCommand({ Bucket: to.name, Key: key, Body: body, ContentType: res.ContentType ?? "application/octet-stream" }),
  );
}

/** Deletes many objects, up to 1000 per request. */
export async function deleteObjects(bucket: Bucket, keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    await bucket.client.send(
      new DeleteObjectsCommand({ Bucket: bucket.name, Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true } }),
    );
  }
}

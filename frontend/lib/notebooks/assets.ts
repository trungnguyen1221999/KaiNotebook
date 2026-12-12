import "server-only";

import { backendApiOrNull, type AssetApiDto } from "@/lib/notebooks/api";

/**
 * A signed URL for a file uploaded into a notebook, from the .NET backend, which checks that the
 * signed-in user may open that notebook (its owner, an invited person, or through link access).
 * With `info`, also its size and type. Null when the key isn't a notebook file, it isn't in storage
 * (with `info`), or the user has no access.
 */
export async function getAsset(key: string, options: { download?: string; info?: boolean } = {}): Promise<AssetApiDto | null> {
  const params = new URLSearchParams({ key });
  if (options.download) params.set("download", options.download);
  if (options.info) params.set("info", "true");

  const res = await backendApiOrNull(`/api/notebooks/assets?${params}`);
  return res ? ((await res.json()) as AssetApiDto) : null;
}

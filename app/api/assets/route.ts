import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import type { Store } from "@/lib/data/store";
import { assetStore } from "@/lib/notebooks/assets";
import { presignDownload } from "@/lib/storage/s3";

/**
 * Stable URL for a notebook upload: checks the signed-in user can open the
 * notebook the object belongs to, then redirects to a short-lived signed URL.
 * Elements store only the object key, so saved pages never hold expiring links.
 *
 * `inline=1` streams the bytes from this origin instead of redirecting, so the
 * page exporter can read images without needing CORS on the bucket.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const params = request.nextUrl.searchParams;
  const key = params.get("key") ?? "";

  let store: Store | null;
  try {
    store = await assetStore(user, key);
  } catch (err) {
    console.error("Could not resolve the asset's backend", err);
    return new NextResponse("Unavailable", { status: 503 });
  }
  if (!store) return new NextResponse("Not found", { status: 404 });
  const download = params.get("download")?.slice(0, 255) || undefined;

  try {
    const url = await presignDownload(store.bucket(), key, 3600, download);
    if (params.get("inline") === "1") {
      const res = await fetch(url);
      if (!res.ok || !res.body) return new NextResponse("Unavailable", { status: 502 });
      return new NextResponse(res.body, {
        headers: {
          "Content-Type": res.headers.get("content-type") ?? "application/octet-stream",
          "Cache-Control": "private, max-age=1800",
        },
      });
    }
    return NextResponse.redirect(url, {
      status: 302,
      // The signed URL lives an hour; let the browser reuse the redirect for half of that.
      headers: { "Cache-Control": "private, max-age=1800" },
    });
  } catch (err) {
    console.error("Could not sign asset URL", err);
    return new NextResponse("Unavailable", { status: 503 });
  }
}

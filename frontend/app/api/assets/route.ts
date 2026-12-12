import { NextResponse, type NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth/session";
import { getAsset } from "@/lib/notebooks/assets";

/**
 * Stable URL for a notebook upload: asks the .NET backend whether the signed-in user can open the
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
  const download = params.get("download")?.slice(0, 255) || undefined;

  try {
    const asset = await getAsset(key, { download });
    if (!asset) return new NextResponse("Not found", { status: 404 });

    if (params.get("inline") === "1") {
      const res = await fetch(asset.url);
      if (!res.ok || !res.body) return new NextResponse("Unavailable", { status: 502 });
      return new NextResponse(res.body, {
        headers: {
          "Content-Type": res.headers.get("content-type") ?? "application/octet-stream",
          "Cache-Control": "private, max-age=1800",
        },
      });
    }
    return NextResponse.redirect(asset.url, {
      status: 302,
      // The signed URL lives an hour; let the browser reuse the redirect for half of that.
      headers: { "Cache-Control": "private, max-age=1800" },
    });
  } catch (err) {
    console.error("Could not get the asset URL", err);
    return new NextResponse("Unavailable", { status: 503 });
  }
}

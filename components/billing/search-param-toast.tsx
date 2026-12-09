"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { toast } from "@/components/ui/toast";

type ToastSpec = { title: string; description?: string; type?: "success" | "error" | "info" };

/** Shows a toast for `?<param>=<value>` (e.g. returning from Stripe), then tidies the URL. */
export function SearchParamToast(props: { param: string; toasts: Record<string, ToastSpec>; drop?: string[] }) {
  return (
    <Suspense fallback={null}>
      <Inner {...props} />
    </Suspense>
  );
}

function Inner({ param, toasts, drop = [] }: { param: string; toasts: Record<string, ToastSpec>; drop?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const value = params.get(param);

  useEffect(() => {
    if (!value) return;
    const spec = toasts[value];
    if (spec) toast.add(spec);
    const next = new URLSearchParams(params);
    for (const key of [param, ...drop]) next.delete(key);
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [value, params, pathname, router, param, toasts, drop]);

  return null;
}

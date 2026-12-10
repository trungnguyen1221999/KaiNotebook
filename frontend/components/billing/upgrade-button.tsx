"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Header shortcut to Pricing for users on the Free plan. */
export function UpgradeButton() {
  return (
    <Button
      variant="outline"
      size="lg"
      nativeButton={false}
      render={<Link href="/dashboard/pricing" />}
      className="hidden rounded-xl border-brand-accent/30 px-3 text-brand-accent hover:bg-brand-accent/5 md:inline-flex"
    >
      <Sparkles data-icon="inline-start" />
      Upgrade
    </Button>
  );
}

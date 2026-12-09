"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { updateProfileName } from "@/lib/settings/actions";

function initials(name: string | null, email: string) {
  return (name?.trim() || email)
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function ProfileForm({ name, email, image }: { name: string | null; email: string; image: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState(name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const dirty = value.trim() !== (name ?? "").trim();

  return (
    <form
      className="flex flex-col gap-6 sm:flex-row sm:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startSaving(async () => {
          const result = await updateProfileName(value);
          if (!result.ok) return setError(result.error);
          toast.add({ title: "Profile saved", type: "success" });
          router.refresh();
        });
      }}
    >
      <Avatar className="size-16">
        {image && <AvatarImage src={image} alt="" />}
        <AvatarFallback className="bg-brand text-lg font-medium text-brand-foreground">
          {initials(value || name, email)}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-2">
        <Label htmlFor="profile-name">Name</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="profile-name"
            value={value}
            maxLength={80}
            autoComplete="name"
            aria-invalid={!!error}
            onChange={(e) => setValue(e.target.value)}
            className="h-9 sm:max-w-sm"
          />
          <Button type="submit" disabled={!dirty || saving} className="h-9">
            {saving && <Spinner data-icon="inline-start" />}
            Save
          </Button>
        </div>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : (
          <p className="text-xs text-muted-foreground">Shown on shared notebooks and invite emails.</p>
        )}
      </div>
    </form>
  );
}

export function SignOutButton() {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => signOutAction())}>
      {pending ? <Spinner data-icon="inline-start" /> : <LogOut data-icon="inline-start" />}
      Sign out
    </Button>
  );
}

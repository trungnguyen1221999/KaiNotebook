"use client";

import { useState } from "react";

import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { setNotification } from "@/lib/settings/actions";
import { NOTIFICATION_OPTIONS, type NotificationKey, type NotificationSettings as Settings } from "@/lib/settings/preferences";

export function NotificationSettings({ initial }: { initial: Settings }) {
  const [values, setValues] = useState(initial);

  const toggle = async (key: NotificationKey, enabled: boolean) => {
    setValues((v) => ({ ...v, [key]: enabled }));
    const result = await setNotification(key, enabled).catch(() => ({ ok: false as const, error: "" }));
    if (!result.ok) {
      setValues((v) => ({ ...v, [key]: !enabled }));
      toast.add({ title: "Couldn't save that setting", description: "Please try again.", type: "error" });
    }
  };

  return (
    <ul>
      {NOTIFICATION_OPTIONS.map((o) => (
        <li key={o.key} className="flex items-center justify-between gap-6 border-t py-4 first:border-t-0 first:pt-0 last:pb-0">
          <label htmlFor={`notify-${o.key}`} className="min-w-0 cursor-pointer">
            <span className="block text-sm font-medium">{o.label}</span>
            <span className="mt-0.5 block text-sm text-muted-foreground">{o.description}</span>
          </label>
          <Switch id={`notify-${o.key}`} checked={values[o.key]} onCheckedChange={(checked) => void toggle(o.key, checked)} />
        </li>
      ))}
    </ul>
  );
}

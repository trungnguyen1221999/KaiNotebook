import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";

import { IntegrationCard } from "@/components/admin/integration-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/admin/format";
import { getIntegrations } from "@/lib/admin/service";

export const metadata: Metadata = { title: "Integrations · Admin · Kai NoteBook" };

export default async function IntegrationsPage() {
  const { canStoreSecrets, services, recentChanges } = await getIntegrations();

  return (
    <>
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Integrations</h2>
        <p className="text-sm text-muted-foreground">
          Keys and models of the outside services. A change takes effect at once, with no restart. A value saved here wins over the configuration; &quot;Use configuration&quot; goes back to it.
        </p>
      </div>

      {!canStoreSecrets && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm" role="alert">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <p>
            <strong className="font-medium">Keys can&apos;t be saved yet.</strong> The backend has no master key to encrypt them with. Set <code className="font-mono">Integrations:MasterKey</code> (see the docs); models and
            sender names can still be changed.
          </p>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {services.map((service) => (
          <IntegrationCard key={service.id} initial={service} canStoreSecrets={canStoreSecrets} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent changes</CardTitle>
          <CardDescription>Who changed which setting. The values are never recorded.</CardDescription>
        </CardHeader>
        <CardContent>
          {recentChanges.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has been changed here yet.</p>
          ) : (
            <ul className="divide-y text-sm">
              {recentChanges.map((c, i) => (
                <li key={`${c.at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{c.actor ?? "An admin"}</span> {c.detail === "reset" ? "went back to the configuration for" : "set"} <code className="font-mono text-xs">{c.target}</code>
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(c.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

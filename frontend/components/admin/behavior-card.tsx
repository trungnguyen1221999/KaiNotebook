import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCount } from "@/lib/admin/format";
import type { LiveBehavior } from "@/lib/admin/types";

const ROWS = [
  { key: "browsing", label: "Browsing site", hint: "Visitors on the landing, sign-in or dashboard pages" },
  { key: "inNotebook", label: "In a notebook", hint: "Visitors with a notebook open" },
  { key: "usingAi", label: "Using AI", hint: "Signed-in users who used the AI" },
  { key: "onPricing", label: "On pricing / billing", hint: "Visitors looking at the plans or paying" },
] as const satisfies readonly { key: keyof LiveBehavior; label: string; hint: string }[];

/** What the visitors of the last 10 minutes are doing, as bars of the same scale. */
export function BehaviorCard({ behavior }: { behavior: LiveBehavior }) {
  const max = Math.max(1, ...ROWS.map((r) => behavior[r.key]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Customer behavior</CardTitle>
        <CardDescription>Last 10 minutes</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-4">
          {ROWS.map(({ key, label, hint }) => {
            const value = behavior[key];
            return (
              <li key={key} title={hint}>
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span>{label}</span>
                  <span className="font-semibold tabular-nums">{formatCount(value)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${label}: ${value}`}>
                  <div className="h-full rounded-full bg-brand-accent" style={{ width: `${(value / max) * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

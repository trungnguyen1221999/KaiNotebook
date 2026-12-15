import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCount } from "@/lib/admin/format";
import type { Funnel } from "@/lib/admin/types";

const percent = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");

/**
 * Visits, then the accounts created in the range and how far they got. The first step counts visits and the others count accounts,
 * because a visitor cannot be followed from one day to the next (see the privacy notes), so the first percentage is sign-ups per visit.
 */
export function FunnelCard({ funnel }: { funnel: Funnel }) {
  const steps = [
    { label: "Visits", value: funnel.visits },
    { label: "Signed up", value: funnel.signups },
    { label: "Made a notebook", value: funnel.createdNotebook },
    { label: "Used the AI", value: funnel.usedAi },
    { label: "Subscribed to Pro", value: funnel.subscribed },
  ];
  const max = Math.max(1, ...steps.map((s) => s.value));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Conversion funnel</CardTitle>
        <CardDescription>Visits, then what became of the accounts created in this range (admins left out). Each percentage is of the step before.</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="space-y-4">
          {steps.map((step, i) => (
            <li key={step.label}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                <span>{step.label}</span>
                <span className="flex items-baseline gap-2">
                  {i > 0 && <span className="text-xs text-muted-foreground">{percent(step.value, steps[i - 1].value)}</span>}
                  <span className="font-semibold tabular-nums">{formatCount(step.value)}</span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${step.label}: ${step.value}`}>
                <div className="h-full rounded-full bg-brand-accent" style={{ width: `${(step.value / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

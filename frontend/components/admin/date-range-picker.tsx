"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays } from "lucide-react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDate } from "@/lib/admin/format";
import { COMPARE_MODES, RANGE_PRESETS, daysBetween, fromLocalDate, isIsoDay, toLocalDate, type CompareMode } from "@/lib/admin/range";
import { cn } from "@/lib/utils";

/**
 * Chooses the days a dashboard page looks at and what to compare them with, Shopify-style: quick ranges, From/To fields, a two-month calendar,
 * "Compare to dates", then Apply. Nothing changes until Apply. The choice lives in the address (`?from=&to=&compare=`), so a page can be shared,
 * bookmarked and reloaded. `today` comes from the server so the quick ranges and the disabled future days agree with the numbers shown.
 */
export function DateRangePicker({ from, to, compare, today, className }: { from: string; to: string; compare: CompareMode; today: string; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const [comparing, setComparing] = useState(compare !== "none");
  const [mode, setMode] = useState<Exclude<CompareMode, "none">>(compare === "none" ? "previous" : compare);

  const reset = () => {
    setStart(from);
    setEnd(to);
    setComparing(compare !== "none");
    setMode(compare === "none" ? "previous" : compare);
  };

  const valid = isIsoDay(start) && isIsoDay(end) && start <= end && end <= today;

  const apply = () => {
    if (!valid) return;
    const next = new URLSearchParams(params);
    next.set("from", start);
    next.set("to", end);
    // "Previous period" is what the backend does when nothing is said, so it keeps the address short.
    if (!comparing) next.set("compare", "none");
    else if (mode === "year") next.set("compare", "year");
    else next.delete("compare");
    next.delete("page");
    router.push(`${pathname}?${next}`);
    setOpen(false);
  };

  const presetFor = (a: string, b: string) =>
    RANGE_PRESETS.find((p) => {
      const r = p.range(today);
      return r.from === a && r.to === b;
    });

  const applied = presetFor(from, to);
  const draftPreset = presetFor(start, end);
  const days = daysBetween(from, to);
  const selected: DateRange | undefined = isIsoDay(start) ? { from: toLocalDate(start), to: isIsoDay(end) ? toLocalDate(end) : undefined } : undefined;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Start from what is applied each time it opens.
        if (next) reset();
      }}
    >
      <PopoverTrigger render={<Button variant="outline" className={cn("justify-start gap-2 font-normal", className)} />}>
        <CalendarDays data-icon="inline-start" />
        <span className="font-medium">{applied?.label ?? "Custom"}</span>
        <span className="text-muted-foreground">
          {from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`} · {days} {days === 1 ? "day" : "days"}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] p-0">
        <div className="flex flex-col sm:flex-row">
          <ul className="flex gap-1 overflow-x-auto border-b p-2 sm:w-40 sm:flex-col sm:overflow-visible sm:border-r sm:border-b-0" aria-label="Quick ranges">
            {RANGE_PRESETS.map((preset) => (
              <li key={preset.id} className="shrink-0">
                <Button
                  variant={draftPreset?.id === preset.id ? "secondary" : "ghost"}
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => {
                    const r = preset.range(today);
                    setStart(r.from);
                    setEnd(r.to);
                  }}
                >
                  {preset.label}
                </Button>
              </li>
            ))}
          </ul>
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-sm">
              <label htmlFor="range-from" className="text-muted-foreground">From</label>
              <Input id="range-from" value={start} onChange={(e) => setStart(e.target.value)} placeholder="YYYY-MM-DD" inputMode="numeric" aria-invalid={!isIsoDay(start) || undefined} />
              <label htmlFor="range-to" className="text-muted-foreground">to</label>
              <Input id="range-to" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="YYYY-MM-DD" inputMode="numeric" aria-invalid={!isIsoDay(end) || undefined} />
            </div>
            <Calendar
              mode="range"
              numberOfMonths={2}
              weekStartsOn={1}
              selected={selected}
              defaultMonth={toLocalDate(from)}
              onSelect={(range) => {
                if (range?.from) {
                  setStart(fromLocalDate(range.from));
                  setEnd(fromLocalDate(range.to ?? range.from));
                }
              }}
              disabled={{ after: toLocalDate(today) }}
              className="[--cell-size:--spacing(8)]"
            />
            <div className="space-y-2 border-t pt-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={comparing} onCheckedChange={(checked) => setComparing(checked === true)} />
                Compare to dates
              </label>
              <NativeSelect className="w-full" value={mode} disabled={!comparing} onChange={(e) => setMode(e.target.value as Exclude<CompareMode, "none">)} aria-label="Compare with">
                {COMPARE_MODES.map((m) => (
                  <NativeSelectOption key={m.id} value={m.id}>
                    {m.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-center justify-between gap-2 border-t pt-3">
              <p className="text-xs text-muted-foreground" aria-live="polite">
                {!valid ? (isIsoDay(end) && end > today ? "A day after today can't be picked" : "Pick a first and last day") : `${daysBetween(start, end)} days`}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button size="sm" disabled={!valid} onClick={apply}>
                  Apply
                </Button>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

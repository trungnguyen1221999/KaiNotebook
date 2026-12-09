import { TemplatePreview } from "@/components/notebooks/template-preview";
import { PAGE_TEMPLATES, TEMPLATE_CATEGORIES, TEMPLATE_KEYS, type PageTemplate } from "@/lib/notebooks/templates";
import { cn } from "@/lib/utils";

function TemplateCard({ id }: { id: PageTemplate }) {
  const t = PAGE_TEMPLATES[id];
  return (
    <figure className="w-40 shrink-0 sm:w-44">
      <TemplatePreview template={id} className="rounded-xl shadow-md transition-transform duration-300 hover:-translate-y-1 hover:rotate-[-1deg]" />
      <figcaption className="mt-3 px-0.5">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span aria-hidden>{t.emoji}</span>
          {t.name}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.description}</p>
      </figcaption>
    </figure>
  );
}

/** One infinitely scrolling row; the list is rendered twice so the loop is seamless. */
function Row({ items, reverse }: { items: PageTemplate[]; reverse?: boolean }) {
  return (
    <div className="flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
      <div
        className={cn(
          "flex w-max gap-6 pr-6 hover:[animation-play-state:paused] motion-safe:animate-[landing-marquee_60s_linear_infinite]",
          reverse && "[animation-direction:reverse]",
        )}
      >
        {[...items, ...items].map((id, i) => (
          <div key={`${id}-${i}`} aria-hidden={i >= items.length || undefined}>
            <TemplateCard id={id} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function TemplateShowcase() {
  const half = Math.ceil(TEMPLATE_KEYS.length / 2);
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap justify-center gap-2">
        {TEMPLATE_CATEGORIES.map(({ id, label }) => {
          const count = TEMPLATE_KEYS.filter((k) => PAGE_TEMPLATES[k].category === id).length;
          return (
            <span key={id} className="rounded-full border bg-card px-3 py-1 text-sm text-muted-foreground">
              {label} <span className="text-foreground tabular-nums">{count}</span>
            </span>
          );
        })}
      </div>
      <div className="space-y-8">
        <Row items={TEMPLATE_KEYS.slice(0, half)} />
        <Row items={TEMPLATE_KEYS.slice(half)} reverse />
      </div>
    </div>
  );
}

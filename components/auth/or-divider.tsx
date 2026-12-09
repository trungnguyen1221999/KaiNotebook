export function OrDivider({ label = "or continue with email" }: { label?: string }) {
  return (
    <div className="relative flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      <span className="uppercase tracking-wider">{label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

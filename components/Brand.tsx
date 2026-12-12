import { cn } from "@/lib/utils/cn";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink font-display text-lg leading-none text-surface",
        className,
      )}
    >
      R
    </span>
  );
}

export function Brand({
  subtitle,
  className,
}: {
  subtitle?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <BrandMark />
      <span className="font-display text-xl tracking-tight text-ink">RStore</span>
      {subtitle ? (
        <>
          <span className="h-4 w-px bg-line-strong" aria-hidden />
          <span className="text-sm text-ink-muted">{subtitle}</span>
        </>
      ) : null}
    </div>
  );
}

import { cn } from "@/lib/utils";

export type StatTone = "default" | "success" | "warning" | "danger";

/** The tone only colours the top edge: the label says what the number is, and text stays in ink. */
const tones: Record<StatTone, string> = {
  default: "border-t-blue",
  success: "border-t-success",
  warning: "border-t-amber-ink",
  danger: "border-t-danger",
};

type StatTileProps = {
  label: string;
  value: string;
  tone?: StatTone;
  /** What exactly is counted, where the label cannot say it all. */
  hint?: string;
};

/** One figure of a dashboard. A term and its description, so place it inside a `<dl>`. */
export function StatTile({ label, value, tone = "default", hint }: StatTileProps) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-lg border border-line border-t-4 bg-surface p-5 shadow-card", tones[tone])}>
      <dt className="type-label">{label}</dt>
      <dd className="mt-2 text-3xl leading-tight font-semibold wrap-anywhere text-navy">{value}</dd>
      {hint && <dd className="type-meta mt-2">{hint}</dd>}
    </div>
  );
}

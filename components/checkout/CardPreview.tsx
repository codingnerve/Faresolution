/**
 * A live picture of the test card being entered. Decorative only (hidden from
 * assistive technology, which reads the labelled fields instead), and marked
 * as a test card on both sides. It shows what is in the form's state; it keeps
 * nothing of its own.
 */
import { MastercardMark, VisaMark } from "@/components/checkout/CardBrandMarks";
import { CARD_NUMBER_LENGTH, detectBrand, type CardBrand } from "@/lib/payments/test-cards";
import { cn } from "@/lib/utils";

type CardPreviewProps = {
  digits: string;
  name: string;
  expiry: string;
  cvv: string;
  /** Shows the back, where the security code is, while that field has focus. */
  flipped: boolean;
  className?: string;
};

const GRADIENTS: Record<CardBrand | "none", string> = {
  none: "linear-gradient(135deg, var(--color-navy) 0%, var(--color-navy-soft) 100%)",
  visa: "linear-gradient(135deg, var(--color-navy) 0%, var(--color-blue-ink) 100%)",
  mastercard: "linear-gradient(135deg, var(--color-navy) 0%, var(--color-violet-ink) 100%)",
};

/** "4242 42•• •••• ••••": typed digits, then a placeholder for each one still to come. */
function previewNumber(digits: string): string {
  return digits
    .padEnd(CARD_NUMBER_LENGTH, "•")
    .slice(0, CARD_NUMBER_LENGTH)
    .replace(/(.{4})(?=.)/g, "$1 ");
}

function TestBadge() {
  return (
    <span className="shrink-0 rounded-xs bg-amber px-1.5 py-0.5 text-[length:clamp(0.5625rem,3cqi,0.6875rem)] leading-none font-bold tracking-[0.12em] whitespace-nowrap text-navy uppercase">
      Test card
    </span>
  );
}

function Chip() {
  return (
    <span className="relative block h-[16cqi] max-h-9 w-[21cqi] max-w-12 overflow-hidden rounded-sm bg-[linear-gradient(135deg,var(--color-amber-light),var(--color-amber)_55%,var(--color-amber-light))] shadow-[inset_0_0_0_1px_rgb(138_90_0/0.35)]">
      <span className="absolute inset-y-0 left-1/3 w-px bg-amber-ink/30" />
      <span className="absolute inset-y-0 right-1/3 w-px bg-amber-ink/30" />
      <span className="absolute inset-x-0 top-1/2 h-px bg-amber-ink/30" />
    </span>
  );
}

const face =
  "absolute inset-0 flex flex-col overflow-hidden rounded-lg p-[6.5cqi] text-white shadow-overlay ring-1 ring-white/10 backface-hidden";

export function CardPreview({ digits, name, expiry, cvv, flipped, className }: CardPreviewProps) {
  const brand = detectBrand(digits);
  return (
    <div
      aria-hidden="true"
      data-brand={brand ?? "none"}
      className={cn("@container w-full max-w-[22rem] perspective-distant select-none", className)}
    >
      <div
        className={cn(
          "relative aspect-[1.586] w-full transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] transform-3d motion-reduce:transition-none",
          flipped && "rotate-y-180",
        )}
      >
        {/* Front */}
        <div className={face}>
          {(["none", "visa", "mastercard"] as const).map((key) => (
            <span
              key={key}
              className={cn(
                "absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none",
                (brand ?? "none") === key ? "opacity-100" : "opacity-0",
              )}
              style={{ backgroundImage: GRADIENTS[key] }}
            />
          ))}
          {/* Soft light and a faint sheen, in the brand's colours. */}
          <span className="absolute -top-1/3 -right-1/4 size-[85cqi] rounded-full bg-[radial-gradient(closest-side,rgb(119_103_216/0.45),transparent)]" />
          <span className="absolute -bottom-1/2 -left-1/4 size-[80cqi] rounded-full bg-[radial-gradient(closest-side,rgb(65_105_225/0.35),transparent)]" />
          <span className="absolute inset-0 bg-[linear-gradient(115deg,transparent_35%,rgb(255_255_255/0.08)_50%,transparent_65%)]" />

          <div className="relative flex items-start justify-between gap-3">
            <TestBadge />
            <span className="flex h-[8cqi] items-center">
              {brand === "visa" && <VisaMark className="text-[length:clamp(1rem,8cqi,1.75rem)] text-white" />}
              {brand === "mastercard" && <MastercardMark className="h-[8cqi]" />}
            </span>
          </div>

          <div className="relative mt-[5cqi]">
            <Chip />
          </div>

          <p className="relative mt-auto font-mono text-[length:clamp(0.875rem,6.6cqi,1.5rem)] leading-none tracking-[0.06em] whitespace-nowrap tabular-nums [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]">
            {previewNumber(digits)}
          </p>

          <div className="relative mt-[5cqi] flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[length:clamp(0.5rem,2.8cqi,0.625rem)] tracking-[0.14em] text-white/65 uppercase">Cardholder</p>
              <p className="mt-0.5 truncate text-[length:clamp(0.6875rem,4cqi,0.9375rem)] font-medium tracking-wide uppercase">
                {name.trim() || "Your name"}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[length:clamp(0.5rem,2.8cqi,0.625rem)] tracking-[0.14em] text-white/65 uppercase">Expires</p>
              <p className="mt-0.5 font-mono text-[length:clamp(0.6875rem,4cqi,0.9375rem)] tabular-nums">{expiry || "MM/YY"}</p>
            </div>
          </div>
        </div>

        {/* Back */}
        <div className={cn(face, "rotate-y-180 p-0")}>
          <span className="absolute inset-0" style={{ backgroundImage: GRADIENTS[brand ?? "none"] }} />
          <span className="relative mt-[9cqi] block h-[14cqi] bg-navy/90" />
          <div className="relative mx-[6.5cqi] mt-[6cqi] flex items-center gap-3">
            <span className="h-[11cqi] flex-1 rounded-xs bg-[repeating-linear-gradient(135deg,#f6f7fa_0_6px,#e7eaf0_6px_12px)]" />
            <span className="flex h-[11cqi] min-w-[16cqi] items-center justify-center rounded-xs bg-white px-2 font-mono text-[length:clamp(0.75rem,4.4cqi,1rem)] text-navy tabular-nums">
              {cvv.padEnd(3, "•")}
            </span>
          </div>
          <div className="relative mx-[6.5cqi] mt-auto mb-[6.5cqi] flex items-end justify-between gap-3">
            <p className="text-[length:clamp(0.5625rem,3cqi,0.75rem)] leading-snug text-white/75">
              Test card for this checkout only. Not a payment card.
            </p>
            <TestBadge />
          </div>
        </div>
      </div>
    </div>
  );
}

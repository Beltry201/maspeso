import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Currency } from "@/lib/types";

const BASE_OPTIONS: { value: Currency; label: string }[] = [
  { value: "COP", label: "COP" },
  { value: "USD", label: "USD" },
  { value: "MXN", label: "MXN" },
];

type Props = {
  value: Currency;
  onChange: (currency: Currency) => void;
  /** Estado local listo (SQLite ok). */
  ready?: boolean;
};

/** Selector global de moneda base — consolida la foto y equivalentes. */
export function BaseCurrencySelect({ value, onChange, ready = true }: Props) {
  return (
    <div className="flex items-center gap-2">
      <Select
        value={value}
        onValueChange={(v) => onChange(v as Currency)}
      >
        <SelectTrigger
          size="sm"
          aria-label="Moneda base"
          className="h-7 gap-1 border-border/80 bg-background/60 px-2 text-xs text-muted-foreground shadow-none hover:text-foreground"
        >
          <span className="text-muted-foreground/80">Base</span>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {BASE_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {ready && (
        <span className="hidden text-[11px] text-muted-foreground/60 sm:inline">
          datos locales
        </span>
      )}
    </div>
  );
}

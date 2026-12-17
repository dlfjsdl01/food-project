"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Option = { value: string; label: string };

/** A single-choice Select whose trigger shows the chosen option's label. */
export function OptionSelect({
  options,
  value,
  onChange,
  label,
  name,
  id,
  className,
}: {
  options: Option[];
  value: string;
  onChange?: (value: string) => void;
  label?: string;
  name?: string;
  id?: string;
  className?: string;
}) {
  return (
    <Select items={options} value={value} name={name} onValueChange={(v) => v != null && onChange?.(String(v))}>
      <SelectTrigger id={id} aria-label={label} className={className} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

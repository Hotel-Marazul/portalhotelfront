"use client";

import type { ComponentProps } from "react";
import { controlClass } from "./Input";
import { useFieldControl } from "./Field";
import { cx } from "./cx";

// Mesma caixa do Input, com altura livre.
export default function Textarea({ className, id, required, ...props }: ComponentProps<"textarea">) {
  const field = useFieldControl();
  return (
    <textarea
      id={id ?? field?.id}
      required={required ?? field?.required}
      aria-invalid={field?.invalid || undefined}
      aria-describedby={field?.describedBy}
      className={cx(controlClass, "h-auto min-h-[60px] resize-y py-2 leading-snug", className)}
      {...props}
    />
  );
}

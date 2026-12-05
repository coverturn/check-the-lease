import React from "react";
import { cn } from "@/lib/utils";

export type ColorBlockTone = "navy" | "forest" | "burgundy";
export type ColorBlockShadow = "none" | "ink" | "clay" | "sage";

export interface ColorBlockProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: ColorBlockTone;
  shadow?: ColorBlockShadow;
  padding?: "md" | "lg";
}

const TONE_MAP: Record<ColorBlockTone, string> = {
  navy: "bg-[var(--navy)] text-[var(--on-dark)]",
  forest: "bg-[var(--forest)] text-[var(--on-dark)]",
  burgundy: "bg-[var(--burgundy)] text-[var(--on-dark)]",
};

const SHADOW_MAP: Record<ColorBlockShadow, string> = {
  none: "",
  ink: "shadow-[var(--shadow-card)]",
  clay: "shadow-[var(--shadow-clay)]",
  sage: "shadow-[var(--shadow-sage)]",
};

export function ColorBlock({
  tone = "navy",
  shadow = "ink",
  padding = "lg",
  className,
  children,
  ...rest
}: ColorBlockProps) {
  return (
    <div
      data-surface="dark"
      className={cn(
        "rounded-[var(--radius-md)] border-2 border-[var(--ink)]",
        TONE_MAP[tone],
        SHADOW_MAP[shadow],
        padding === "lg" ? "p-6 sm:p-10" : "p-5 sm:p-7",
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

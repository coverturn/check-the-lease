import React from "react";
import { cn } from "@/lib/utils";

export type CardShadow = "ink" | "clay" | "sage" | "sun" | "none";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  shadow?: CardShadow;
  surface?: "paper" | "paper-2";
  interactive?: boolean;
  padding?: "sm" | "md" | "lg";
}

const SHADOW_MAP: Record<CardShadow, string> = {
  ink: "shadow-[var(--shadow-card)]",
  clay: "shadow-[var(--shadow-clay)]",
  sage: "shadow-[var(--shadow-sage)]",
  sun: "shadow-[var(--shadow-sun)]",
  none: "",
};

const PAD_MAP = {
  sm: "p-4 sm:p-5",
  md: "p-5 sm:p-6",
  lg: "p-6 sm:p-8",
};

export function Card({
  shadow = "ink",
  surface = "paper",
  interactive = false,
  padding = "md",
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border-2 border-[var(--ink)]",
        surface === "paper" ? "bg-[var(--paper)]" : "bg-[var(--paper-2)]",
        SHADOW_MAP[shadow],
        interactive && "ctl-card-interactive",
        PAD_MAP[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

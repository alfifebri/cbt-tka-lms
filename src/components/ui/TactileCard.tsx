import type { HTMLAttributes } from "react";

export interface TactileCardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
}

export default function TactileCard({
  interactive = false,
  className = "",
  children,
  ...rest
}: TactileCardProps) {
  const classes = [
    "rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_3px_0_0_#E2E8F0]",
    interactive
      ? "transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_5px_0_0_#E2E8F0]"
      : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type TactileButtonVariant =
  | "primary"
  | "success"
  | "warning"
  | "neutral"
  | "dark";

export type TactileButtonSize = "sm" | "md" | "lg";

export interface TactileButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TactileButtonVariant;
  size?: TactileButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  children?: ReactNode;
}

const variantClasses: Record<TactileButtonVariant, string> = {
  primary:
    "border border-transparent bg-[#2563EB] text-white shadow-[0_4px_0_0_#1E40AF] hover:bg-[#1D4ED8]",
  success:
    "border border-transparent bg-[#059669] text-white shadow-[0_4px_0_0_#047857] hover:bg-[#047857]",
  warning:
    "border border-transparent bg-[#D97706] text-white shadow-[0_4px_0_0_#B45309] hover:bg-[#B45309]",
  neutral:
    "border border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_4px_0_0_#E2E8F0] hover:bg-slate-50",
  dark: "border border-transparent bg-[#334155] text-white shadow-[0_4px_0_0_#0F172A] hover:bg-[#1E293B]",
};

const sizeClasses: Record<TactileButtonSize, string> = {
  sm: "h-9 gap-1.5 rounded-lg px-3.5 text-xs",
  md: "h-11 gap-2 rounded-xl px-5 text-sm",
  lg: "h-12 gap-2 rounded-xl px-6 text-[15px]",
};

export default function TactileButton({
  variant = "primary",
  size = "md",
  fullWidth = false,
  loading = false,
  disabled = false,
  className = "",
  children,
  type = "button",
  ...rest
}: TactileButtonProps) {
  const classes = [
    "inline-flex select-none items-center justify-center font-semibold tracking-tight",
    "transition-all duration-75 active:translate-y-[4px] active:shadow-none",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-60",
    variantClasses[variant],
    sizeClasses[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}

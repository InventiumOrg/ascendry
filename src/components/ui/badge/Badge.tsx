import React from "react";

type BadgeVariant = "light" | "solid";
type BadgeSize = "sm" | "md";
type BadgeColor =
  | "primary"
  | "success"
  | "error"
  | "warning"
  | "info"
  | "light"
  | "dark";

interface BadgeProps {
  variant?: BadgeVariant; // Light or solid variant
  size?: BadgeSize; // Badge size
  color?: BadgeColor; // Badge color
  startIcon?: React.ReactNode; // Icon at the start
  endIcon?: React.ReactNode; // Icon at the end
  children: React.ReactNode; // Badge content
}

const Badge: React.FC<BadgeProps> = ({
  variant = "light",
  color = "primary",
  size = "md",
  startIcon,
  endIcon,
  children,
}) => {
  // A pill carrying a tinted wash of its own colour. It was a tracked mono
  // uppercase word on a flat field, which is a typesetter's mark: at a glance
  // a row of them read as running text rather than as state. Sentence case in
  // the page's own face, with the tint doing the signalling.
  const baseStyles =
    "inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 font-medium whitespace-nowrap leading-none";

  // Define size styles
  const sizeStyles = {
    sm: "text-[11.5px]",
    md: "text-[12.5px]",
  };

  // Define color styles for variants
  const variants = {
    light: {
      primary:
        "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200",
      success:
        "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400",
      error:
        "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400",
      warning:
        "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400",
      info: "bg-blue-light-50 text-blue-light-700 dark:bg-blue-light-500/15 dark:text-blue-light-400",
      light: "bg-gray-100 text-gray-600 dark:bg-white/5 dark:text-gray-400",
      dark: "bg-gray-500 text-white dark:bg-white/5 dark:text-white",
    },
    solid: {
      primary: "bg-brand-500 text-white dark:text-white",
      success: "bg-success-500 text-white dark:text-white",
      error: "bg-error-500 text-white dark:text-white",
      warning: "bg-warning-500 text-white dark:text-white",
      info: "bg-blue-light-500 text-white dark:text-white",
      light: "bg-gray-400 dark:bg-white/5 text-white dark:text-white/80",
      dark: "bg-gray-700 text-white dark:text-white",
    },
  };

  // Get styles based on size and color variant
  const sizeClass = sizeStyles[size];
  const colorStyles = variants[variant][color];

  // `data-chip` carries nothing on screen. It is a hook for print: a printer
  // drops background colours, and a pill whose whole signal is its tinted wash
  // comes out as a bare word. The rule that gives it an outline instead lives
  // in globals.css under `@media print`.
  return (
    <span data-chip className={`${baseStyles} ${sizeClass} ${colorStyles}`}>
      {startIcon && <span className="mr-1">{startIcon}</span>}
      {children}
      {endIcon && <span className="ml-1">{endIcon}</span>}
    </span>
  );
};

export default Badge;

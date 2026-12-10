import { cn } from "@/lib/utils";

type LogoProps = {
  /** Size of the square mark in pixels. */
  size?: number;
  /** Extra classes for the wordmark. */
  className?: string;
  /** Hide the "progresso coach" wordmark, showing only the mark. */
  markOnly?: boolean;
  /** Treatment for green surfaces: white mark with green bars, white text. */
  inverted?: boolean;
  onDark?: boolean;
};

export function Logo({ size = 32, className, markOnly, inverted, onDark }: LogoProps) {
  return (
    <span className="flex items-center gap-2.5">
      <svg
        aria-hidden
        viewBox="0 0 512 512"
        width={size}
        height={size}
        className="shrink-0"
      >
        <rect
          width="512"
          height="512"
          rx="112.64"
          className={cn(
            inverted ? "fill-white" : onDark ? "fill-[#10b981]" : "fill-primary-deep",
          )}
        />
        <g
          className={cn(
            inverted
              ? "fill-primary-deep"
              : onDark
                ? "fill-[#221f1d]"
                : "fill-white dark:fill-background",
          )}
        >
          <rect x="128" y="272" width="72" height="120" rx="20" />
          <rect x="216" y="202" width="72" height="190" rx="20" />
          <rect x="304" y="132" width="72" height="260" rx="20" />
        </g>
        <circle
          cx="404"
          cy="120"
          r="30"
          className={cn(
            inverted
              ? "fill-primary"
              : onDark
                ? "fill-[#d1fae5]"
                : "fill-[#a7f3d0] dark:fill-[#d1fae5]",
          )}
        />
      </svg>
      {!markOnly && (
        <span
          className={cn(
            "font-heading text-base font-semibold lowercase tracking-[-0.01em]",
            inverted ? "text-white" : onDark ? "text-[#f3efe9]" : "text-foreground",
            className,
          )}
        >
          progresso{" "}
          <span
            className={cn(
              inverted ? "text-[#a7f3d0]" : onDark ? "text-[#10b981]" : "text-primary-deep",
            )}
          >
            coach
          </span>
        </span>
      )}
    </span>
  );
}

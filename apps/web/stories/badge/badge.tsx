import { cva, type VariantProps } from "class-variance-authority"
import type * as React from "react"
import { cn } from "@/lib/utils"

/* a small soft pill */
const badgeVariants = cva("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs", {
  variants: {
    variant: {
      default: "bg-gc-surface-hover text-gc-ink-soft",
      secondary: "bg-gc-blue/30 text-gc-ink",
      destructive: "bg-accent-red-10 text-accent-red-80",
      success: "bg-gc-green/25 text-gc-ink",
      outline: "border border-gc-surface-hover text-gc-ink-soft",
      warning: "bg-gc-violet/40 text-gc-ink",
    },
  },
  defaultVariants: {
    variant: "default",
  },
})

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }

import { Spinner } from "@/components/Spinner"
import { cn } from "@/lib/utils"

type LoadingSpinnerProps = {
  className?: string
  size?: "sm" | "md" | "lg"
}

const PX = { sm: 16, md: 28, lg: 44 }

/** The dashboard's loading mark: the site's flip-dot spinner at three sizes. */
export function LoadingSpinner({ className, size = "md" }: Readonly<LoadingSpinnerProps>) {
  return <Spinner size={PX[size]} label="Loading" className={cn("text-gc-ink", className)} />
}

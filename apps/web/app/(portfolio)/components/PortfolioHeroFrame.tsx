import type { ReactNode } from "react"

type Theme = "portfolio" | "bd"

type Props = {
  theme?: Theme
  /** Extra classes for the outer shell (e.g. a section-specific background). */
  className?: string
  children: ReactNode
}

/**
 * Left 58px rail + md:border-l shell so the header's vertical rule continues
 * through the hero at scrollY === 0 (header drops its border-r when scrolled).
 */
export function PortfolioHeroFrame({
  theme = "portfolio",
  className = "",
  children,
}: Readonly<Props>) {
  const border = theme === "bd" ? "border-bd-rule" : "border-black"
  const text = theme === "bd" ? "text-bd-cream font-bd-display" : "text-black"

  return (
    <div className={`border-b ${border} md:border-l ${className}`}>
      <div className="flex">
        <div
          className={`hidden md:flex w-[58px] border-r ${border} flex-col items-center shrink-0 ${
            theme === "bd" ? "justify-start py-8" : ""
          }`}
        >
          {theme === "bd" ? (
            // biome-ignore lint/a11y/useAriaPropsSupportedByRole: decorative vertical label div
            <div
              className={`flex flex-col items-center gap-y-5 font-normal ${text} tracking-tight`}
              aria-label="脳波念 — brain, wave, intent"
            >
              <span className="text-[34px] leading-none">脳</span>
              <span className="text-[14px] leading-none text-bd-purple">│</span>
              <span className="text-[34px] leading-none">波</span>
              <span className="text-[14px] leading-none text-bd-purple">│</span>
              <span className="text-[30px] leading-none text-bd-live/85">念</span>
            </div>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  )
}

import { PortfolioChrome } from "./PortfolioChrome"

export default function PortfolioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gc-page">
      <PortfolioChrome />
      {children}
    </div>
  )
}

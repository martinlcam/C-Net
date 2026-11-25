import Link from "next/link"

const links = [
  { label: "Attributions", href: "/attributions" },
  { label: "GitHub", href: "https://github.com/martinlcam" },
  { label: "LinkedIn", href: "https://www.linkedin.com/in/martin-xoku" },
  { label: "Instagram", href: "https://www.instagram.com/_martincam_/" },
]

const link =
  "rounded-full px-3 py-1.5 text-sm text-gc-faint outline-none transition-colors duration-150 ease-snap hover:bg-gc-surface hover:text-gc-ink focus-visible:bg-gc-surface focus-visible:text-gc-ink"

/* padded in by the sheet's 6% rail, so it lines up with the columns above */
export function FooterSection() {
  return (
    <footer className="flex flex-col items-center justify-between gap-4 bg-gc-page px-[6%] py-8 md:flex-row">
      <p className="text-sm text-gc-faint">
        © {new Date().getFullYear()} Martin Cam. All rights reserved.
      </p>
      <nav aria-label="Footer" className="-mx-3 flex flex-wrap justify-center gap-1">
        {links.map((item) =>
          item.href.startsWith("/") ? (
            <Link key={item.label} href={item.href} className={link}>
              {item.label}
            </Link>
          ) : (
            <a
              key={item.label}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={link}
            >
              {item.label}
            </a>
          )
        )}
      </nav>
    </footer>
  )
}

import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, SOCIAL } from "@/lib/site"
import { PortfolioChrome } from "./PortfolioChrome"

/* who this site is about, in the form search engines read (schema.org Person) */
const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  jobTitle: "VP of Engineering",
  worksFor: { "@type": "Organization", name: "Futurity", url: "https://futurity.work" },
  address: { "@type": "PostalAddress", addressLocality: "Vancouver", addressCountry: "CA" },
  alumniOf: { "@type": "EducationalOrganization", description: "Cognitive Science" },
  knowsAbout: [
    "Software engineering",
    "TypeScript",
    "React",
    "Next.js",
    "Self-hosting",
    "Brain-computer interfaces",
  ],
  sameAs: Object.values(SOCIAL),
}

export default function PortfolioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-screen bg-gc-page">
      <PortfolioChrome />
      <script
        type="application/ld+json"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON built above, no user input
        dangerouslySetInnerHTML={{ __html: JSON.stringify(person) }}
      />
      {children}
    </div>
  )
}

/**
 * Constant-time string compare. Prevents trivial timing-attack distinguishers
 * on the BD_INGEST_KEY. The token is low-stakes (gates a public-readable EEG
 * stream from being polluted) but it's a one-liner to do right.
 */
export function tokensMatch(a: string, b: string): boolean {
  // an unset key (see keyFor) matches nothing, not the empty token
  if (!b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= (a.codePointAt(i) ?? 0) ^ (b.codePointAt(i) ?? 0)
  }
  return diff === 0
}

// The dev defaults are public (they are in this file), so they apply only when the process is
// explicitly told it is in development. Anything else, including NODE_ENV not being set at
// all, gets no default: with the variable missing the endpoint turns everyone away.
function keyFor(name: string, devDefault: string): string {
  return process.env[name] || (process.env.NODE_ENV === "development" ? devDefault : "")
}

export function ingestKey(): string {
  return keyFor("BD_INGEST_KEY", "dev-insecure-key")
}

/**
 * Key for the /bay/live storage stream. The API only hands this to a superuser
 * session, so a browser without superuser access can't open the bay WS.
 */
export function bayViewKey(): string {
  return keyFor("BAY_VIEW_KEY", "dev-insecure-bay-key")
}

import { describe, expect, test } from "bun:test"
import { dirname, join } from "node:path"
import { AUTH_COOKIE_NAMES, authCookies } from "./auth-cookies"

/* @auth/core's own defaults, from the copy next-auth runs on (lib/utils/cookie.js). */
async function authCoreDefaults(): Promise<Record<string, { name: string; options: object }>> {
  const nextAuth = dirname(require.resolve("next-auth/package.json"))
  const core = dirname(require.resolve("@auth/core/package.json", { paths: [nextAuth] }))
  const { defaultCookies } = await import(join(core, "lib/utils/cookie.js"))
  return defaultCookies(true)
}

describe("authCookies", () => {
  test("outside development, the session and the four sign-in checks are __Host-", () => {
    const cookies = authCookies({ NODE_ENV: "production" }) ?? {}
    for (const [key, name] of Object.entries(AUTH_COOKIE_NAMES)) {
      const cookie = cookies[key as keyof typeof cookies]
      expect(cookie?.name).toBe(name)
      expect(name.startsWith("__Host-")).toBe(true)
      // What the __Host- prefix needs: Secure, Path=/, no Domain.
      expect(cookie?.options).toMatchObject({ secure: true, path: "/" })
      expect(cookie?.options).not.toHaveProperty("domain")
    }
  })

  test("each keeps the options @auth/core gives it over https", async () => {
    const defaults = await authCoreDefaults()
    const cookies = authCookies({ NODE_ENV: "production" }) ?? {}
    for (const key of Object.keys(AUTH_COOKIE_NAMES)) {
      expect(cookies[key as keyof typeof cookies]?.options).toEqual(defaults[key].options)
    }
    // The CSRF token is __Host- already, so it is left to @auth/core.
    expect(defaults.csrfToken.name).toBe("__Host-authjs.csrf-token")
  })

  test("development keeps next-auth's own names", () => {
    expect(authCookies({ NODE_ENV: "development" })).toBeUndefined()
  })
})

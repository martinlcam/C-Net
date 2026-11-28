# Security Policy

## Supported versions

Only the current `main` branch is supported. It is what runs at https://martin.cam.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately, either way:

- GitHub's private reporting: the **Security** tab of this repository, then
  **Report a vulnerability**.
- The contact form at https://martin.cam/contact.

Include what you found, how to reproduce it, and what an attacker could do with it.

You can expect a reply within a week. Fixes for confirmed problems go straight to `main`,
and you will be credited in the fix unless you ask not to be.

## Scope

In scope: the code in this repository and the site at martin.cam, including the dashboard,
its API and its websocket endpoints.

Out of scope: denial of service by volume, findings that need physical access to the server,
and third-party services the dashboard only links to.

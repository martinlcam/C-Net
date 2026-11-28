# Contributing to C-Net

C-Net is a personal homelab dashboard, so most changes come from its owner. Fixes and
suggestions are still welcome. This page covers what a change needs before it can merge.

## Setup

C-Net is a Bun Turborepo; Bun is both the package manager and the runtime.

```bash
bun install
bun run dev:raw     # web app only, sign-in stubbed, no database or API needed
bun run dev         # everything; needs a repo-root .env and `bun run db:start`
```

## Before you open a pull request

```bash
bun run lint:check  # Biome
bunx turbo build    # type-check and build
```

CI runs the same two, plus commitlint and SonarQube.

- Branch off `main` and open a pull request against it. A merge to `main` deploys.
- If you change the database schema, run `bun run db:generate` and commit the migration
  files in the same change. Production only applies migrations that are in the repo.
- Never edit files under `apps/api/src/generated/`. They are rebuilt from the controllers.

## Commit messages

Commits follow Conventional Commits and are checked by commitlint:

```
<type>(<scope>): <subject>
```

- Types: `feat`, `fix`, `docs`, `refactor`, `chore`, `test`, `ci`, `deps`, `style`, `security`.
- Header and every body line: 100 characters at most.
- Start the subject in lower case.

## Code style

- Biome formats and lints; `bun run format` fixes what it can.
- Use `type X = { ... }` for object shapes.
- Comments explain why, not what.
- UI: 8px corners on buttons, fields and cards; motion eases with `--ease-snap` and stays
  under 300ms.

## License

C-Net is licensed under GPL-3.0. By contributing you agree that your work is released under
the same license.

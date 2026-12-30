# Game · `exp-game-1`

M0 displays a moving mint marker on a calibration grid. Replace that example during the first approved gameplay milestone.

Use Node 24 and npm. Run `npm ci`, `npx playwright install chromium`, then `npm run dev`. Open the local URL printed by Vite. Run `npm run check` for formatting, lint, types, unit tests, build and Chromium. Preview tests use port 4173.

Read [working agreements](AGENTS.md), [roadmap](docs/roadmap.md), [module map](docs/architecture.md) and [requirements](specs/000-product-requirements.md). Shared skills live in .agents/skills. Agent definitions are in .agents/agents and .codex/agents. Use grill-me for discovery and write-spec to record decisions.

CI checks PRs. Configure Pages for GitHub Actions before manually dispatching Deploy Pages. An approved semantic version tag triggers the release workflow. See [distribution](specs/009-ci-cd.md).

Use Node 24, npm, zip and unzip on the build host. The browser suite also starts a fixture server on port 4174 and temporary archive previews starting at 4190. `npm run check` includes integration tests and a production build. It packages the game under distribution and tests the extracted ZIP at two paths. To package an existing build run `npm run package:zip`. See [candidate checklist](docs/release-candidate.md).

Use [the balance review](docs/balance-review.md) and [listing instructions](docs/itch-io/README.md) when those milestones apply. The tag workflow produces a draft for verification. It does not publish automatically.

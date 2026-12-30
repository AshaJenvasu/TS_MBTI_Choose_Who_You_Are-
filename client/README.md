# client

The frontend of this project (vinext + React): the quiz and the result reveal. See the [main README](../README.md) for the whole picture and first-time setup.

Not deployed yet.

## Commands

Run these in `client/`.

```bash
bun run dev      # dev server; pages that call the API also need `cd server && bun run dev`
bun run verify   # tests and type check
bun run e2e      # Playwright end-to-end tests
```

Before `bun run e2e`:

- Start Postgres: `cd server && bun run db:up`
- On a new machine, install the browser: `bun run playwright install chromium`
- Do not run it while the server tests are running. Both use the same database.

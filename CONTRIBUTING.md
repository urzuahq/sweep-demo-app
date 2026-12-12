# Contributing

## Branches

Create a branch from `main` named `<type>/<short-description>`, for example `fix/overlap-check` or
`feature/booking-reminders`. Types in use: `feature`, `fix`, `docs`, `chore`.

## Before you open a pull request

- Run `scripts/ci.sh`. It must pass.
- Add or update tests for the behaviour you changed. Bug fixes should come with a test that fails
  without the fix.
- Keep the change focused. Do not mix unrelated refactors, formatting changes or dependency bumps into
  the same pull request.
- Update `README.md` when you change setup steps, scripts, configuration or the API.

## Style

- TypeScript strict mode; avoid `any` and non-null assertions.
- Validate input at the HTTP boundary with the schemas in `src/validation.ts`; keep business rules in
  `src/services` and SQL in `src/repositories`.
- Add a comment only when the reason for the code is not obvious from reading it.
- Commit messages: a short imperative summary line, with a body when the reason is not obvious.

## Pull requests

Describe what changed and why, and mention anything that needs a close look. Link the issue
if there is one.

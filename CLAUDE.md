# CLAUDE.md

Spec: `docs/spec.md` is the source of truth. Read it before any task.

- Plan first. Don't write code until I approve the plan.
- One feature at a time (F01 → F06). Stop after each one for my review.
- Don't add dependencies, features or files outside the spec without asking.
- If the spec is unclear, ask. Don't guess.
- Mock fetch in tests. Never call the real API from automated tests.
- Before finishing a feature, run `npm test`, `npm run lint` and `npm run build`.
- Don't commit or push. I'll do it myself.
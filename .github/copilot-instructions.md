# Copilot instructions

- The API contract is defined by `docs/openapi.json` and the shared Zod schemas in `shared/`.
- Never invent endpoints or request/response fields. Update the shared schema and regenerate the OpenAPI contract when an API changes.
- Never expose rank scoring rules, XP, thresholds, or progress in public user summaries.
- When wiring APIs, preserve the existing UI exactly; resolve differences in the data layer and do not restyle screens.

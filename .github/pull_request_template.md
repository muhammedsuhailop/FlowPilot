## Summary
<!-- Describe what this PR changes and link the relevant story/ADR -->

## Checklist
- [ ] Acceptance criteria verified
- [ ] `tenantId` isolation enforced across DB / Qdrant / Storage / APIs
- [ ] No direct business DB writes from `services/ai-service`
- [ ] TypeScript strict typecheck, ESLint, Prettier, and unit tests pass
- [ ] Python `ruff check` and `pytest` pass (if `services/ai-service` touched)
- [ ] Relevant `docs/` or ADRs updated

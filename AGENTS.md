# SketchBoard Engineering Rules

These rules are permanent instructions for everyone working in this repository.

## 1. Code quality

- Follow SOLID, DRY, KISS, and YAGNI principles where appropriate.
- Write clean, simple, readable, and maintainable code.
- Enable TypeScript strict mode.
- Avoid unnecessary abstractions and dependencies.
- Avoid duplicated logic and unexplained magic numbers.
- Use descriptive names for variables, functions, components, and files.
- Keep functions focused on one responsibility.
- Separate UI, business logic, drawing engine, persistence, and networking.
- Avoid deeply nested conditions.
- Never introduce temporary hacks without documenting their limitations.
- Prefer composition over unnecessary inheritance.
- Preserve existing working functionality.

## 2. Mandatory commenting standards

Write meaningful English comments for every important module and non-obvious block of logic.

Comments must explain, where relevant:

- Why the implementation exists.
- How complex logic works.
- Mathematical formulas.
- Coordinate transformations.
- State management.
- Drawing algorithms.
- Error handling.
- Edge cases.
- Performance optimizations.
- Database transactions.
- Real-time synchronization.
- Security decisions.

Use JSDoc for important exported functions and public interfaces.

Every complex algorithm must include explanatory comments and meaningful variable names. Do not add redundant comments to obvious statements. Keep comments updated when code changes.

The project owner should be able to understand and debug the application independently by reading the source code and its comments.

## 3. Error handling

- Never silently ignore errors.
- Provide meaningful error messages, typed errors, and appropriate recovery mechanisms.
- Document complicated bugs, their root causes, and fixes in `docs/TROUBLESHOOTING.md`.

## 4. Testing

- Write tests alongside each feature.
- Run relevant lint, formatting, type checking, unit tests, integration tests, and production builds.
- Never disable tests or strict compiler rules just to make a build pass.

## 5. Git workflow

Before changing files, inspect Git status and existing changes.

- Preserve unrelated user modifications.
- Create small, meaningful conventional commits after verified milestones.
- Check staged files for secrets.
- Push verified commits to the configured and authorized GitHub remote.
- Never force-push or rewrite existing history.
- If Git authentication or a remote is unavailable, report the exact blocker.

## 6. Development workflow

For every implementation part:

1. Inspect the existing code.
2. Identify dependencies and affected modules.
3. Create a short implementation checklist.
4. Implement the requested feature.
5. Add meaningful comments.
6. Handle edge cases.
7. Write and execute tests.
8. Review code quality.
9. Update documentation.
10. Commit verified changes.
11. Push to GitHub when authorized.
12. Report actual results and remaining issues.

Maintain `docs/PROGRESS.md` and `docs/DECISIONS.md` throughout development.

Never fabricate performance metrics or test results. Complete only the requested implementation part.

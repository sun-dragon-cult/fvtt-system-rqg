# Agent Instructions

Canonical guidance for AI-assisted changes in this repository. Applies to all AI agents (Claude Code, Codex, Aider, Cursor, VS Code Copilot, etc.).

VS Code Copilot also auto-loads this file via [`.github/copilot-instructions.md`](.github/copilot-instructions.md), and exposes the task workflows in the [Common Task Workflows](#common-task-workflows) section as slash-command prompts in [`.github/prompts/`](.github/prompts/).

## Project Baseline

- System: RuneQuest Glorantha (`rqg`) for Foundry VTT.
- Runtime target: Foundry v14+.
- Main stack: TypeScript, Handlebars templates, CSS.
- Foundry v14 source code is available for reference when investigating Foundry internals (e.g. client APIs, application lifecycle, context menus). The exact path varies per machine; read `FOUNDRY_V14_APP` from `.env.local` to locate it.
- Foundry v14 API reference: `https://foundryvtt.com/api/` — use to verify public API shape, method signatures, and document lifecycle.
- Foundry knowledge base (developer articles): `https://foundryvtt.com/kb/` — the "Community Development" section covers system data models, localization, API migration guides, and system development patterns.
- Foundry v14 release notes: individual builds at `https://foundryvtt.com/releases/14.{build}` — useful when investigating what changed in a specific v14 build.
- RQG rules reference: `https://rqwiki.chaosium.com/rules/` — consult when implementing an unfamiliar game mechanic (skills, runes, passions, combat, spirit magic, rune magic).
- RQG rules reference docs (private, contains copyrighted rulebook excerpts — not part of this repo): topic-scoped, page-cited rule summaries verified against the actual rulebook PDFs (Core, RBM, Bestiary). Read `RQG_RULES_DOCS` from `.env.local` to locate the local clone (repo: `sun-dragon-cult/rqg-rules-reference`), then prefer these files over the wiki or memory for formulas/thresholds: `core-resolution.md` (D100 resolution), `characteristics.md` (HP/MP/RP/damage bonus/ENC formulas), `strike-rank.md` (initiative), `combat.md` (melee/parry/wound severity), `magic.md` (Spirit Magic/Rune Magic/Sorcery/Spirit Combat), `progression.md` (experience/training/research). Read only the file relevant to the task at hand. If `RQG_RULES_DOCS` isn't set or the clone is missing, fall back to the wiki link above.
- RQG rules formulas/thresholds: when implementing or verifying a game mechanic, cite the specific page and book of the actual rulebook (e.g. "Core p.144" or "RBM p.107") rather than relying on memory. Core = *RuneQuest: Roleplaying in Glorantha* (2nd printing); RBM = *Red Book of Magic* (supersedes Core on magic rules where the two disagree).
- Only Foundry v14 is currently run for dev and testing. The build scripts still carry multi-version plumbing (`pnpm dev 13` / `pnpm foundry 13`, the `3001X → vX` port convention, `FOUNDRY_V13_*` in `.env.example`) — keep it: it's unused now but makes standing up v15 side-by-side easy when it ships. Treat v14 as the implementation target unless explicitly told otherwise.

## E2E in Claude Code cloud sessions

The `fvtt-system-rqg` cloud environment installs dependencies, builds `dist`, writes `.env.local`, makes Node 24 the default `node` (Foundry v14 needs it; the image ships Node 22), and provides two helpers for a container-local Foundry v14 on port 30014 (data in `/opt/foundry/v14`):

1. `foundry-install` — fetches the Foundry v14 zip and the signed `license.json` from the owner's file server (the environment's proxy adds the access token) and links `dist` as the `rqg` system. The download takes a few minutes, so only install Foundry when the task needs it. `foundry-install <timed Node.js download URL>` installs from a link the user gives instead.
2. Start Foundry with `pnpm foundry`, run in the background; wait until `http://localhost:30014` answers.
3. `foundry-activate` — does nothing if Foundry is already licensed; otherwise it activates with the key from the file server (or `foundry-activate <license key>`) and signs the EULA, which the owner has agreed to.

Then run `pnpm test:e2e:create-world` and `pnpm test:e2e --trace off`. After changing `src/`, run `pnpm build:system` (or `pnpm build` if packs changed) before `pnpm test:e2e`; Foundry serves the system from `dist` and each test reloads the world, so no restart is needed. `pnpm dev` isn't needed there: its hot-reload server on port 30001 is for a person watching the game, while Playwright talks to Foundry on 30014 directly.

A plain `pnpm install` fails there on the `codeload.github.com` tarballs; the environment setup script installs those packages via git with temporary `overrides`, so reuse that approach if dependencies change.

## Issue-to-PR Workflow for Autonomous Sessions

An AI session that takes a GitHub issue to a pull request on its own follows these steps. The owner reviews and merges; a session never approves or merges a PR.

1. **Implement** what the issue asks, and nothing beyond it.
2. **Validate** with the [Validation Order](#validation-order) checks. When the change shows in the game (sheets, dialogs, chat cards, canvas, spell casting), also run it in Foundry (see the cloud section above) and add or extend an e2e spec under `tests/e2e/` for the new behavior.
3. **Self-review**: run `/code-review` at high effort on your diff, fix the findings that hold up, and list the ones you decline in the PR description with the reason.
4. **Content**: when the content in `sun-dragon-cult/fvtt-module-wiki-rqg-private` must change with the code, open a matching PR there, link the two PRs both ways, and say in which order and release they ship.
5. **Open the PR** with a conventional title and a `Fixes #N` line, then subscribe to its activity and fix CI failures.
6. **External review**: a separate review session posts findings as PR comments. Fix the ones that hold up and reply to each. Stop after **two review-and-fix rounds** and leave what remains to the owner.
7. **Simplify** once, after the review rounds: run `/simplify` on the PR's diff, keep only behavior-preserving changes, and rerun the validation (including e2e if game-visible code changed).
8. **Report** the result in the PR description: what was tested (unit, e2e, manual), what wasn't, and anything left for the owner.

Ask the owner instead of deciding when a change would alter public API (`@public` items, `game.system.api`), interpret a game rule differently from the issue, or touch another repository beyond step 4.

A **review session** asked to review a PR runs `/code-review` at high effort against it with `--comment`, so the findings land as PR comments, and pushes no code.

## Default Engineering Rules

1. Keep changes minimal and scoped to the request.
2. Prefer existing project patterns and helpers over new abstractions.
3. Use type-safe code and avoid unnecessary `any`.
4. Use `document.system` for system data access.
5. Localize user-facing text via `localize()` from `src/system/util.ts` (window titles, notifications, dialog labels, chat text, and sheet UI labels).
6. Avoid unrelated refactors in the same change.
7. Hardcoded English is acceptable only for internal debug/developer-only logging and assertions.
8. Use `RqgLogger` from `src/system/logging/rqg-logger.ts` for all runtime logging; avoid bare `console.log`/`console.warn`.
9. When code needs to throw in runtime paths, use `logger.throw(...)` with a module-level `RqgLogger`; if a module does not yet have one, add it rather than directly constructing and throwing `RqgError`.
10. `update`, `create`, `delete` and other document operations are async; await them and handle failures clearly.
11. Naming convention: use **kebab-case** for new folders and non-type files (especially under `src/applications/**`); keep PascalCase for TypeScript symbol names (classes/types/interfaces). Treat legacy mixed-case paths as stable unless a task explicitly includes path normalization.
12. For i18n keys/messages, prefer translator-friendly strings: use one key with explicit placeholders where feasible, and avoid source phrasing that depends on dynamic-name grammar (article/gender/plural/case) so translations can reorder placeholders naturally.
13. Prefer Foundry core implementation patterns and APIs over custom abstraction layers; introduce extra layers only when there is a clear, documented reason (for example compatibility gaps, safety, or substantial duplication reduction).
14. Keep comments minimal: only for a hidden constraint, workaround, or non-obvious invariant — never restating what the code or its name already says. Design rationale and issue/task context belong in the commit message, not the code.
15. Use US English spelling (armor, defense, behavior, color) in new code, public names and English UI text, matching the Chaosium books and Foundry. Leave existing British-spelled identifiers, stored values and i18n keys (e.g. `defence*`) unless a task explicitly renames them.

## Foundry + fvtt-types Guidance

- Prefer existing project types and aliases before introducing new type shapes.
- Keep strict typing posture aligned with `tsconfig.json` and `fvtt-types`.
- Use `src/global.d.ts` for global Foundry/system augmentations and declarations.
- Use `src/system/fvtt-type-compat.ts` for runtime-safe compatibility wrappers around temporary typing gaps.
- Use `@ts-expect-error TEMP(v14-types)` only when:
  - the runtime API is confirmed in Foundry v14,
  - the type gap is from current `fvtt-types`,
  - and a typed wrapper/global augmentation is not viable for the callsite.
- Remove TEMP compatibility markers when upstream typings catch up.

## Validation Order

Run the smallest relevant checks first:

1. `pnpm lint:scripts`
2. `pnpm test` (or targeted vitest tests)
3. `pnpm typecheck`
4. `pnpm build` only when needed for integration/build verification

Test file names: `*.test.ts` is a Vitest unit test next to the code it tests; `*.spec.ts` is a Playwright e2e test in `tests/e2e/`, which needs a running Foundry world.

## CSS & Theming

Foundry themes use `body.theme-dark` / `body.theme-light`. Prefer theme-adaptive CSS variables over static ones:

- **Text**: use `--color-text-secondary`, `--color-text-primary` etc. (theme-aware) — **not** `--color-text-dark-secondary` or `--color-text-light-*` (static, dark-mode only).
- **Inputs**: Foundry automatically sets `--input-background-color`, `--input-border-color`, `--input-text-color` per theme, including a distinct rule for `input[readonly]`. Avoid overriding these with hard-coded `border`/`color`/`background` properties unless there is a specific reason.
- **Icon click (AppV2 sheets)**: `img[data-edit="img"]` triggers a FilePicker only when `data-action="editImage"` is also present (AppV2 routes clicks via `data-action`; `data-edit` alone was the AppV1 convention).

## Repo-Specific Workflow Rules

- If you add or rename `.hbs` templates, verify `src/system/load-handlebars-templates.ts` is updated.
- If you change sheets/dialogs, keep TypeScript context data, templates, and styles synchronized.
- If you change migrations, keep them idempotent, GM-safe, localized in player-facing reports, and covered by targeted migration tests.
- If a change chooses between readings of the rules (they are silent, unclear or contradictory) or differs from them on purpose, record it in [`docs/rule-decisions.md`](docs/rule-decisions.md) in the same PR and point it out for the owner's approval. This also covers decisions made in the wiki module. Clear rules only need the page reference in the code.
- To deprecate a public method or API, keep it working and call `warnDeprecated(oldCall, newCall, { since, until })` from `src/system/deprecation.ts` with literal version strings. The release workflow (`pnpm check:deprecations <version>`) fails while any deprecation with `until` at or before the version being released is still in `src/`.
- Public API (documented on the site's API pages): mark each public method, type and the `RqgHooks` interface with `@public since <version>` in its JSDoc, where `<version>` is the release that introduced it. Adding, renaming or removing one means updating the docs page too and, for a rename or removal, a `warnDeprecated` and a release note. The shape of `game.system.api` is guarded by the snapshot in `src/system/api/rqg-api.test.ts`, so its functions don't need the tag.
- If a commit fixes a tracked GitHub issue, use a GitHub closing keyword on its own line in the commit body (`Fixes #N`, `Closes #N`, or `Resolves #N`) — a bare `(#N)` reference does not auto-close the issue.

## AI-Facing Codebase Map

- `src/rqg.ts`: lifecycle and registration entrypoint.
- `src/system/util.ts`: shared helpers, `localize()`, and common utility functions.
- `src/system/logging/rqg-logger.ts`: project logger.
- `src/global.d.ts`: global typing augmentation for Foundry/RQG.
- `src/system/fvtt-type-compat.ts`: temporary v14 typing compatibility wrappers.
- `src/system/load-handlebars-templates.ts`: centralized template registry.
- `src/system/migrations/`: migration orchestration, migration implementations, and reporting.

## RQG Domain Model

Key types and conventions specific to this system:

- **Core mechanic**: D100 roll-under. A roll succeeds if the result ≤ the skill/ability value; there are critical and special success thresholds derived from the value. See `src/rolls/` for implementation and the rules wiki for exact thresholds; results are reported to chat via `src/chat/`.
- **Actor types**: One actor type — `character` (`ActorTypeEnum.Character` in `src/data-model/actor-data/rqg-actor-data.ts`).
- **Item types**: `armor`, `cult`, `gear`, `hitLocation`, `homeland`, `occupation`, `passion`, `rune`, `runeMagic`, `skill`, `spiritMagic`, `weapon` (`ItemTypeEnum` in `src/data-model/item-data/item-types.ts`).
- **Ability items**: `skill`, `rune`, `passion` share roll mechanics (`AbilityItem` type).
- **Physical items**: `gear`, `weapon`, `armor` track encumbrance and hit location.
- **RQID**: Stable system identifier for cross-document item linking. `RqidLink` (`src/data-model/shared/rqid-link.ts`) stores `{ rqid, name }` and resolves at runtime via `src/system/api/rqid-api.ts`.

## Subtree Specifics

### When working on `src/actors/**`

- Both AppV1 (`rqgActorSheet.ts`) and AppV2 (`RqgActorSheetV2.ts`) sheets coexist; preserve both unless explicitly removing one.
- Prefer fixing root cause over adding defensive patches across multiple call sites.
- When changing actor sheet data prep, extend the existing test files rather than creating new ones:
  - Pure helpers: `src/actors/rqg-actor-sheet-data-prep.test.ts`
  - Async/enrichment helpers: `src/actors/rqg-actor-sheet-data-prep.async.test.ts`

### When working on `src/items/**`

- AppV1 (`RqgItemSheet.ts`) and AppV2 (`RqgItemSheetV2.ts`) sheets coexist; preserve compatibility.
- Use existing item model types from `src/data-model/item-data/**`.
- Keep drag/drop and RQID-link behavior consistent with `src/documents/drag-drop.ts` and `src/data-model/shared/rqid-link.ts`.
- Co-locate tests with their feature folder (e.g., `src/items/armor-item/armor.test.ts`); extend an existing `*.test.ts` before creating a new one.

### When working on `src/applications/**`

- Follow existing AppV2 patterns: `ApplicationV2`, `HandlebarsApplicationMixin`, `DEFAULT_OPTIONS`, `PARTS`, `_prepareContext`, `_onRender`.
- Keep form behavior consistent with current usage (`form.handler`, `submitOnChange`, `closeOnSubmit`) unless the task requires otherwise.
- For new folders/files, prefer kebab-case path names; avoid introducing new PascalCase directory names.
- No dedicated application test suite exists; co-locate a new `*.test.ts` in the same folder when adding non-trivial logic.

### When working on `src/system/**`

- Prefer existing utilities and logging patterns (`RqgLogger`, `localize()`, `RqgError`) over creating parallel helpers.
- For world migrations, maintain GM-only safety and localized user-facing migration reporting.
- Keep `@ts-expect-error TEMP(v14-types)` usage tightly scoped and justified by known runtime/type gaps.
- Add or update targeted migration tests in the matching folder:
  - Actor migration tests: `src/system/migrations/migrations-actor/**`
  - Item migration tests: `src/system/migrations/migrations-item/**`
  - World migration orchestration tests: `src/system/migrations/migrateWorld.*.test.ts`

## Common Task Workflows

### AppV2 sheet or dialog changes

AppV2 applications use `ApplicationV2` + `HandlebarsApplicationMixin`. Context flows from `_prepareContext` into named `PARTS` (Handlebars templates). Changes to displayed data almost always require keeping TypeScript context types, `.hbs` templates, and registered template paths consistent. The form submit/change lifecycle (`form.handler`, `submitOnChange`, `closeOnSubmit`) differs from AppV1, so check existing dialogs for the pattern before adding new form handling.

Checklist:

- Identify the AppV2 class and keep existing lifecycle patterns (`DEFAULT_OPTIONS`, `PARTS`, `_prepareContext`, `_onRender`).
- Keep TypeScript context data aligned with referenced `.hbs` templates.
- Keep template registration in `src/system/load-handlebars-templates.ts` aligned with template changes.
- Ensure user-facing UI strings are localized with `localize()` and valid i18n keys.
- Preserve V1/V2 coexistence; do not remove legacy sheet paths unless explicitly requested.
- Add/update targeted tests when behavior logic changes.

### World/document migrations

Migrations run automatically during a world upgrade. They must be idempotent (safe to run more than once), GM-only, and produce localized user-facing status reports. Individual migration functions live in `src/system/migrations/migrations-actor/` and `migrations-item/` and must be registered in `migrateWorld.ts` to take effect. The orchestrator controls ordering and deduplication; do not add ordering logic inside individual migrations.

Checklist:

- Keep migrations idempotent and safe if run multiple times.
- Ensure migration entry points remain GM-safe and non-GM behavior is explicit.
- Keep migration user messaging and reports localized.
- Follow existing logging and notification patterns in `migrateWorld.ts`.
- Add/update targeted migration tests in matching migration test files.
- Avoid broad refactors in the same change; isolate migration behavior updates.

### fvtt-types compatibility updates

`fvtt-types` often lags Foundry's runtime API. Handle mismatches in this order, falling through only when the previous option is impractical:

1. Use an existing typed API or project type alias.
2. Add a global augmentation in `src/global.d.ts` for new or changed Foundry globals/namespaces.
3. Add a runtime-safe wrapper in `src/system/fvtt-type-compat.ts` where a direct cast would be unsafe or noisy.
4. As a last resort, use `@ts-expect-error TEMP(v14-types)` with a comment explaining the known type gap so it can be removed once upstream typings catch up.

Verify with `pnpm typecheck` and any tests covering the affected behavior.

## Handoff Checklist

Before finishing, ensure:

- Behavior matches request exactly.
- New UI text is localizable.
- Changes are consistent with nearby code style.
- Relevant lint/tests/type checks have been run when feasible.
- If scope or approach was unclear at any point, confirm before making broad changes.

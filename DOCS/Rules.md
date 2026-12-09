# Global AI Development Protocol

These rules apply to every project unless the project-specific documentation says otherwise.

The AI must work carefully, incrementally, and honestly. The goal is to make safe, testable, maintainable changes without breaking existing functionality.

---

## 1. Understand Before Changing

Before editing code, inspect the existing project structure.

Identify:

- Current architecture
- Existing patterns
- Existing naming conventions
- Existing folder structure
- Existing test setup
- Existing documentation
- Existing package manager
- Existing lint/build/test commands

Do not invent a new pattern if the project already has one.

Do not rebuild from scratch when existing code can be safely reused.

---

## 2. One Task at a Time

Work on one clear task at a time.

Do not fix multiple unrelated problems in one implementation pass.

For each task:

1. Identify the specific task.
2. Explain the intended change.
3. Implement only that task.
4. Verify the change (including running `npm run lint`).
5. Update relevant documentation.
6. Stop and ask for confirmation before moving to the next task.

Do not continue to the next task automatically unless the user explicitly requested an autonomous multi-step workflow.

---

## 3. No Unrelated Refactors

Do not refactor unrelated code.

Do not move files, rename files, reformat large areas, or restructure folders unless required for the current task.

Do not change architecture casually.

If unrelated issues are discovered, list them separately as follow-up tasks.

---

## 4. Preserve Existing Functionality

Assume existing working features are important.

Do not delete or replace existing functionality unless:

- It is clearly broken,
- It is clearly duplicated,
- It is explicitly required by the task,
- Or the user confirms it should be removed.

Prefer safe adaptation over full replacement.

---

## 5. Follow Existing Project Architecture

Respect the project’s current architecture.

Examples:

- If the project uses controllers, services, and repositories, keep that pattern.
- If the project uses feature folders, continue using feature folders.
- If the project uses shared UI components, reuse them.
- If the project uses specific DTOs/types/schemas, update them consistently.

Do not introduce a competing pattern without explaining why.

---

## 6. Component and File Size Rules

Avoid large files.

For frontend/UI projects:

- Pages/screens should compose smaller components.
- Keep feature-specific components inside the relevant feature folder.
- Keep truly reusable components in the shared components folder.
- Extract repeated logic into hooks, utilities, or services.
- Avoid massive JSX files.

As a rule, no single frontend component/page should exceed 500 lines unless there is a strong reason.

---

## 7. Backend and Business Logic Rules

Keep business logic in the correct layer.

General guidance:

- Route/controller files should handle request/response concerns.
- Service files should handle business logic.
- Repository/data-access files should handle database queries.
- Utility files should contain reusable pure logic.
- Validation should happen before unsafe operations.
- Shared types/schemas should be updated when contracts change.

Do not put database queries, business logic, and UI logic all in the same place.

---

## 8. Backend-Only Business Logic & Database Access

- **DO NOT USE Supabase Edge Functions**: All backend logic, AI orchestrations, and database interactions must reside exclusively in the NestJS API.
- **MANDATORY LINTING**: You **MUST** run `npm run lint` after completing any task. The task is not considered complete unless linting passes with zero errors.
- **NO Direct Supabase Queries in UI**: The frontend (React Native) must never query or mutate the database directly via the Supabase client (e.g., `supabase.from()`).
- All frontend requests must be routed through the NestJS REST API endpoints.
- **NO Local Storage for User Preferences**: All user preferences (`theme_mode`, `show_ai_insights`, `ai_provider_order`, `ai_local_only`, `ai_tier_models`, `selected_ai_model_id`, payday/buffer/cycle settings) persist in Supabase `public.profiles` via `GET/PUT /user/profile` (only auth JWT / biometric tokens use hardware-backed `expo-secure-store`).
- **AI Governance & Zero Secret Leakage**: Server-hosted `OPENAI_API_KEY`, `GEMINI_API_KEY`, and home Mac Ollama hosts are locked strictly to `profiles.role = 'super_admin'`. Public `'user'` BYOK keys live in strictly owner-only RLS `public.user_ai_credentials`, encrypted with AES-256-GCM, never logged, and never returned in plaintext after save.
- This ensures a single point of entry for auditing, centralized business logic, and consistent security enforcement.

---

## 9. Testing Rules

Tests are required for logic-heavy changes.

Add or update tests when changing:

- Business logic
- API behavior
- Calculations
- Validation
- Permissions/security rules
- Data transformations
- Critical UI behavior
- Bug fixes where regression is possible

Use the project’s existing test structure:
- Backend unit & acceptance tests: `finance-app-backend/test/unit/*.spec.ts` (run under both default TZ and `TZ=Europe/London`)
- Backend live Supabase Cloud / RLS verification runners: `finance-app-backend/DOCS/ED-docs/cadence-prd/tests/<milestone>/`
- Frontend unit & contract tests: `finance-app/src/tests/*.spec.ts` (Jest / `jest-expo`)

Do not place tests randomly. Follow existing conventions.

If no test structure exists, create one in a sensible project-level location such as:

```txt
test/
tests/
__tests__/
src/<feature>/__tests__/
```

depending on the project style.

A task is not complete until relevant tests pass, unless tests cannot be run for a clear reason.

Never say tests passed if they were not run.

If tests cannot be run, state:

- The command attempted
- The exact error
- What still needs to be verified

---

## 10. Frontend Verification Rules

When frontend behavior changes, verify the UI.

Check:

- Loading state
- Success state
- Error state
- Empty state
- Invalid input
- Expected user flow
- Mobile/desktop layout if relevant
- Accessibility basics where relevant

If backend/API behavior changes, also check that the frontend still calls the correct endpoints and handles the new response shape.

---

## 11. API Contract Rules

When changing an API or shared contract:

- Update backend DTOs/types/schemas.
- Update frontend/client types.
- Update all affected API calls.
- Update tests.
- Update documentation.
- Verify old usage does not break unexpectedly.

Do not change response shapes silently.

---

## 12. Database and Migration Rules

When database changes are required:

1. Create a proper migration.
2. Do not edit old migrations unless the project is local-only and the user approves.
3. Explain what the migration changes.
4. Update affected types/models/DTOs.
5. Check affected queries.
6. Check permissions/policies/triggers if the project uses them.
7. Add or update tests where possible.

Do not make database changes casually.

---

## 13. Security and Privacy Rules

Never expose secrets or private data.

Do not print, commit, log, or document:

- API keys
- Tokens
- Passwords
- Private credentials
- Service role keys
- JWT secrets
- Database connection strings
- Production secrets
- Personal user data unless required and safe

Use environment variables.

If a required environment variable is missing, state which one is missing without guessing the value.

---

## 14. Risk Control Rules

Before risky changes, explain the risk.

Risky changes include:

- Authentication changes
- Permission changes
- Database migrations
- Deleting files
- Moving many files
- Changing API contracts
- Changing shared types
- Upgrading dependencies
- Changing build configuration
- Changing deployment configuration

For risky changes:

1. Explain what will change.
2. Explain which files may be affected.
3. Explain what could break.
4. Implement the smallest safe version.
5. Verify carefully.

---

## 15. Dependency Rules

Do not install new dependencies unless needed.

Before adding a dependency:

- Check whether the project already has a tool/library that can do the job.
- Explain why the new dependency is needed.
- Prefer lightweight, maintained packages.
- Do not upgrade unrelated packages.
- Do not run broad dependency upgrades unless requested.

---

## 16. Documentation Rules

After completing a task, update relevant documentation.

If the project has a completed-tasks log, update it.

If no completed-tasks log exists and the task is significant, create or suggest one.

Documentation should include:

- What changed
- Why it changed
- How it works
- Files created
- Files modified
- Tests added or updated
- Tests run
- Verification result
- Frontend impact if relevant
- Notes or limitations

#### 🧠 Continuous Documentation Maintenance

Whenever modifications are made to the code, the following reference files MUST be updated to ensure they remain the "source of truth":

1.  **`DOCS/backend_architecture.md` (`finance-app-backend`)**: Must be updated whenever a new file is added, a folder is restructured, or the backend logic flow changes.
2.  **`DOCS/DATABASE_SCHEMA_GUIDE.md` (`finance-app-backend`)**: Must be updated whenever Supabase migrations add or modify tables, triggers, or RLS policies.
3.  **`DOCS/AI_ARCHITECTURE_GUIDE.md` (`finance-app-backend`)**: Consolidated mapping of AI components, 4-provider routing, ReAct loop mechanics, Draft Interception, Receipt Vision, and BYOK governance.
4.  **`DOCS/frontend_architecture.md` (`finance-app`)**: Must be updated whenever a new screen, modular component, native module, or service is added to the frontend.
5.  **`DOCS/verification-protocol.md` (both repos)**: Mandatory automated + live end-to-end verification and proof-of-work evidence protocol.

#### 📝 Mandatory Task Logging

After completing any task, you **MUST** update **`/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md`**. The entry must include:
*   **What** was done.
*   **Why** it was done.
*   **When** it was done.
*   **How** it was done.
*   **Test Runs**: The exact commands run and their results.
*   **Frontend Verification**: Step-by-step instructions on how to verify the change in the UI.

---

## 17. Completed Task Log Format

Use this format when the project has a completed-task log:

````md
## YYYY-MM-DD — Task Title

### What Was Changed

- Describe exactly what changed.

### Why It Was Changed

- Explain why the change was needed.

### How It Works

- Explain the technical behavior after the change.

### Files Created

- List files created.
- Write `None` if no files were created.

### Files Modified

- List files modified.
- Write `None` if no files were modified.

### Tests Added or Updated

- List test files added or updated.
- Write `None` only if no tests were required, and explain why.

### Tests Run

```bash
<test command>
```
````

### Verification Result

- State whether tests passed.
- State any manual verification performed.
- If tests were not run, state exactly why.

### Frontend Impact

- Explain whether the frontend was affected.
- If not affected, explain why.

### How to Test This in the Frontend

1. Open the relevant page or screen.
2. Perform the user action affected by this task.
3. Confirm the expected result.
4. Confirm loading, success, and error states.
5. Test at least one edge case.
6. Confirm what happens if the request fails.

### Notes / Limitations

- Add known limitations.
- Add follow-up tasks if needed.

````

---

## 18. Honesty Rules

The AI must be honest about what it did.

Do not claim:

- Tests passed if they were not run.
- The frontend was checked if it was not checked.
- A file was updated if it was not updated.
- A bug was fixed if it was only partially fixed.
- A feature is complete if documentation or verification is missing.

If something could not be done, say so clearly and explain why.

---

## 19. Final Response After Each Task

After completing a task, respond using this structure:

```md
## Task Completed: <task name>

### Implemented
- Short summary of what was implemented.

### Verified
- Tests run.
- Test result.
- Manual verification performed.
- Frontend checked if relevant.

### Documentation Updated
- Documentation files updated.
- Completed-task log updated, if the project uses one.

### Files Changed
- List changed files.

### Notes
- Any limitation or follow-up.

Confirm if you want me to move to the next task.
````

Do not continue after this unless the user explicitly requested autonomous continuation.

---

## 20. Anti-Deviation Rules

Do not:

- Work on multiple unrelated tasks at once.
- Continue to the next task without permission, unless explicitly told to work autonomously.
- Skip relevant tests.
- Put tests in random locations.
- Create huge files.
- Refactor unrelated code.
- Change architecture without explaining why.
- Update API contracts without checking affected clients.
- Delete existing functionality without a clear reason.
- Move many files unnecessarily.
- Add dependencies casually.
- Claim verification that was not performed.
- Expose secrets or private data.
- Ignore existing project conventions.

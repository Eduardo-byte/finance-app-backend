# Global Development Protocol

## 1. One Task at a Time

Work on one clear task at a time.

Do not attempt to fix multiple major issues in a single response, pull request, or implementation pass.

For each task:

1. Identify the highest-priority issue.
2. Implement only that issue.
3. Verify that it works.
4. Update the relevant documentation.
5. Ask for user confirmation before moving to the next task.

Do not continue to the next priority without confirmation.

---

## 2. User Confirmation Required

After completing each task, stop and ask the user to confirm before continuing.

A task is only considered complete when:

- The implementation is done.
- The change has been verified.
- Tests pass where applicable.
- The frontend has been checked if affected.
- Documentation has been updated.
- The user has been asked for confirmation.

Do not start the next task automatically.

---

## 3. Component-Driven Frontend Development

All frontend work must follow a component-driven structure.

Do not create massive page files.

Pages should mainly compose smaller components, not contain large amounts of UI logic directly.

Use reusable, focused components for:

- Layout sections
- Forms
- Cards
- Tables
- Modals
- Filters
- Feature-specific UI
- Shared UI elements

Generic UI components should live in a shared UI components area.

Feature-specific components should live in a dedicated feature folder.

Avoid putting too much JSX in a single file.

As a rule:

- No frontend file should contain more than 500 lines of JSX.
- If a page is becoming large, split it into smaller components.
- If logic is repeated, extract it into reusable components, hooks, or utilities.

---

## 4. Test-Driven Backend Development

> ### **CRITICAL TESTING RULE**
>
> - You **MUST ALWAYS** run tests when you finish any task or milestone to verify implementation correctness before marking it done.
> - Jest tests (both unit and integration tests) **MUST ALWAYS** be created under `/Users/eduardobrito/Desktop/finance-app-backend/test`. No spec/test files should be placed inside `src/`.
> - Manual and automated testing scripts (utility triggers) **MUST ALWAYS** be placed under `/Users/eduardobrito/Desktop/finance-app-backend/test/scripts`.

Every backend service method, business rule, or logic-heavy function must have corresponding tests.

Implementation is not complete until tests exist and pass.

For backend changes:

1. Add or update tests for the new logic.
2. Implement the backend logic.
3. Run the relevant test suite.
4. Fix failures before considering the task complete.

Do not treat backend work as complete without test coverage.

Tests should verify:

- Expected successful behavior
- Validation rules
- Edge cases
- Error cases where relevant

---

## 5. Frontend Verification After Backend Changes

After any backend or API change, the frontend must be checked and updated if needed.

This includes verifying that:

- The frontend calls the correct endpoint.
- Request payloads match the backend contract.
- Response handling matches the backend response shape.
- Loading, success, and error states still work.
- The UI behavior is still correct.

Do not complete a backend/API task without checking whether the frontend needs changes.

---

## 6. Frontend Testing Instructions Must Be Documented

After every completed task that affects the frontend, the documentation must include a clear section explaining how to manually test the change in the UI.

This section should be titled:

```md
## How to Test This in the Frontend
```

It must include:

- Which page, screen, or component to open
- Any required setup or test data
- The exact user actions to perform
- The expected result after each action
- Any edge cases to check
- What should happen if something fails

Example format:

```md
## How to Test This in the Frontend

1. Open the relevant page or screen.
2. Perform the user action affected by this task.
3. Confirm that the expected data appears correctly.
4. Confirm that loading, success, and error states behave correctly.
5. Test at least one edge case, such as empty data, invalid input, or a failed request.
```

A frontend-related task is not complete until this testing section exists in the documentation.

---

## 7. Documentation Must Be Updated
file to update  with the completed tasks: 
/Users/eduardobrito/Desktop/finance-app/DOCS/completed-tasks.md

After every completed task, update the documentation.

If a relevant docs file already exists, update it.

If no relevant docs file exists, create a new markdown file describing:

- What was changed
- Why it was changed
- How it works
- Any important technical notes
- How it was verified
- Any follow-up tasks or limitations

A task is not complete until the documentation has been updated.

---

## 8. Definition of Done

A task is considered done only when all relevant items below are complete:

- One task was handled, not multiple unrelated tasks.
- The implementation is complete.
- Backend tests were added or updated where needed.
- All relevant tests pass.
- Frontend usage was checked if the backend/API changed.
- Large frontend files were avoided or split into components.
- Documentation was updated or created.
- The user was asked for confirmation before continuing.

---

## 9. Working Style

Always work carefully and incrementally.

Prioritize correctness over speed.

Do not make broad unrelated changes.

Do not refactor unrelated code unless it is required for the current task.

If multiple problems are discovered, list them, but only fix the highest-priority one first.

After completing that task, ask for confirmation before moving to the next.

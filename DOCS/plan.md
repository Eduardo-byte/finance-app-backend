I have finished analyzing both your frontend and backend codebases. I have a crystal-clear, exhaustive plan to transform this app into a highly structured **Monthly Household Cashflow & Budgeting Masterpiece** with a clean backend calculation layer and unified custom navigation layout!

We will keep existing code structures, database schemas, and RLS bypass patterns fully intact, only expanding them to support:
1. **Dynamic model extensions**: `TransactionType`, `TransactionScope`, and `AccountType`.
2. **Account filter flags**: `included_in_safe_to_spend` to accounts.
3. **Monthly payroll & buffer parameters**: `payday_day` and `minimum_safe_buffer` on `profiles`.
4. **Backend Calculation Engine**: `FinancialSummaryService` computing safe-to-spend today, projected leftovers, upcoming commitments, and contribution ratios (with strictly positive, friendly couple terminology!).
5. **Unified Navigation Refactoring**: Renaming/refactoring screens directly to:
   - **Home** (Dashboard)
   - **Ledger** (Transactions)
   - **Plan** (Budgets & Plan setup)
   - **Together** (Shared cockpit)
   - **Insights** (Analytics)
   while preserving **AI Chat** and **Settings** under a clean drawer, sub-stack, or streamlined top-level links!

Here is our complete implementation plan.

---

### 1. Overview
The goal is to elevate this app from a raw transactional log to an elite, structured household finance model.
* On the **Backend**, we will create a dedicated `FinancialSummaryService` and controller (`/dashboard/monthly-summary`) that maps cash flows cleanly based on a dynamic target month. It computes spendable accounts balance, deducts upcoming commitments, sums up unspent category budgets (so we never double-count spending limits), and applies minimum safe buffers.
* On the **Frontend**, we will restructure the Bottom Tab Navigation to form the **Home, Ledger, Plan, Together, Insights** view list, providing quick-action floating forms to add income, expenses, savings contributions, and recurring bills.

---

### 2. Key Changes

#### Backend (finance-app-backend)
* **`supabase/migrations/20260619000000_add_safe_to_spend_and_payday.sql`**: Already created successfully! Adds `included_in_safe_to_spend` on accounts, and `payday_day` and `minimum_safe_buffer` on profiles.
* **`src/services/financial-summary.service.ts`**: Implements the core financial calculations (Safe-to-Spend formula, projected leftover, contribution ratios, balancing suggestions).
* **`src/controllers/dashboard.controller.ts`**: Exposes the `GET /dashboard/monthly-summary?month=YYYY-MM` endpoint.
* **`src/app.module.ts`**: Registers the new backend logic.

#### Frontend (finance-app)
* **`src/navigation/AppNavigator.tsx`**: Reorganize tabs to Home, Ledger, Plan, Together, Insights (and support Settings & AI Chat cleanly).
* **`src/screens/HomeScreen.tsx`**: Rewritten from `DashboardScreen.tsx` to use the new monthly summary DTO (shows Safe to Spend today, payday indicators, leftover projections, spent pace warnings, and bill lists).
* **`src/screens/LedgerScreen.tsx`**: Refactored from `TransactionsScreen.tsx` to filter by month, account, category, nature, and owner.
* **`src/screens/PlanScreen.tsx`**: Built out of `BudgetsScreen.tsx` to serve as the planning center (manage expected income sources, recurring bills, budgets, and minimum buffers).
* **`src/screens/TogetherScreen.tsx`**: Refactored to display household income splits, contribution ratios, bills paid, and suggest friendly balancing contributions.
* **`src/screens/InsightsScreen.tsx`**: Re-engineered from `AnalyticsScreen.tsx` to render category spend, nature splits, subscription totals, and fixed vs. flexible breakdowns.

---

### 3. Implementation Steps

#### Step 3.1: Backend Structure
1. **Apply Migration**: Run `supabase db push` or use raw sql query proxy execution to ensure local Supabase database schemas are updated with the new columns.
2. **Implement `FinancialSummaryService`**: Map all components recursively (fetching user profiles, fetching filtered accounts where `included_in_safe_to_spend = true`, fetching upcoming bills/debt minimums from `recurring_transactions`, querying budgets, calculating unspent budget envelopes, and computing fair income contributions).
3. **Expose REST Endpoint**: Wire up `GET /dashboard/monthly-summary` in `DashboardController`.
4. **Write Calculations Unit Tests**: Create unit tests (`financial-summary.spec.ts`) validating formula limits, transfers exclusion, and private transaction isolation.

#### Step 3.2: Frontend Restructuring
5. **Update Navigation Types & AppNavigator**: Reconfigure routes to use Home, Ledger, Plan, Together, and Insights.
6. **Implement HomeScreen**: Renders cards sequentially: Safe to Spend Today, Income received vs expected, Bills coming, Budget remaining, Savings progress, Leftover projection, and Warnings.
7. **Implement PlanScreen**: Exposes forms to adjust Expected Income, Payday offsets, Buffer ceilings, Category Budgets, and Subscriptions.
8. **Implement TogetherScreen**: Computes and displays combined household balances, partner splits, bills paid, and suggestions without "debt/owes" wording.
9. **Implement InsightsScreen**: Builds custom bar/pie graphs displaying category spending, nature splits, fixed vs flexible expenses, and MoM percentages.
10. **Test Private transaction leakage**: Verify joint dashboard cards strictly exclude hidden transactions.

---

### 4. Technical Considerations
* **Unspent Budget Envelopes**: Instead of subtracting full limits, we use `max(0, budget_limit - actual_spent)` so that if a user has spent nothing, the safe-to-spend is reduced by the envelope, but if they spend, it's counted against the envelope—preventing double counting.
* **Friendly Shared Language**: Suggesting splits as "Partner paid 60%, Current user paid 40%. Balancing suggestion is $X from Current user to Partner" using supportive wealth-coaching terms.

---

### 5. Success Criteria
* Safe to Spend is calculated recursively and dynamically based on payday dates.
* Frontend bottom tabs match exactly: **Home, Ledger, Plan, Together, Insights**.
* The app compiles and passes all TypeScript checks cleanly.

---

Please **toggle to Act mode** using the button below and we will begin building this elite Cashflow Planner immediately!
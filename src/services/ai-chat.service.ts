import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { AiService } from 'src/services/ai.service';

interface Account {
  id: string;
  name: string;
  type: string;
  balance: number;
}

interface Category {
  id: string;
  name: string;
  type: string;
}

interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  date: string;
  categories: { name: string } | { name: string }[] | null;
  note?: string;
}

interface Budget {
  id: string;
  amount: number;
  month: number;
  year: number;
  categories: { name: string } | { name: string }[] | null;
}

interface RecurringBill {
  id: string;
  amount: number;
  frequency: string;
  next_run_date?: string;
  note?: string;
}

interface SavingGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date?: string;
}

interface AgentAction {
  type: string;
  parameters?: Record<string, unknown>;
}

interface AgentData {
  action?: AgentAction;
  reply: string;
}

function getStringParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = '',
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      return val;
    }
    if (typeof val === 'number') {
      return String(val);
    }
  }
  return defaultValue;
}

function getFloatParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = 0,
): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number') {
      return val;
    }
    if (typeof val === 'string') {
      const parsed = parseFloat(val);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return defaultValue;
}

function getIntParam(
  obj: Record<string, unknown>,
  keys: string[],
  defaultValue = 0,
): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number') {
      return Math.round(val);
    }
    if (typeof val === 'string') {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return defaultValue;
}

/**
 * Service to orchestrate the AI Financial Copilot Chat.
 * Category: AI Core Chat & Action Executing Service.
 * Flow:
 * 1. Fetches full contextual information from ALL financial endpoints (Accounts, Categories, Transactions, Budgets, Recurring Bills, Saving Goals).
 * 2. Compiles a premium system prompt.
 * 3. Sends prompt + history to AiService.
 * 4. Parses AI JSON response.
 * 5. Executes automatic actions (creating categories, logging transactions) directly on the DB.
 */
@Injectable()
export class AiChatService {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly aiService: AiService,
  ) {
    // Initialized
  }

  private getClient() {
    return this.supabaseService.getClient();
  }

  async processChat(
    message: string,
    history: { role: string; content: string }[],
    provider = 'local',
    model?: string,
  ) {
    const supabase = this.getClient();

    const userRes = await supabase.auth.getUser();
    const user = userRes.data.user;
    if (!user) throw new Error('User not found');

    // 1. Fetch ALL Financial Endpoints Context (automatic RLS applies)
    const accountsRes = await supabase.from('accounts').select('*');
    const accounts: Account[] | null = accountsRes.data;

    const categoriesRes = await supabase.from('categories').select('*');
    const categories: Category[] | null = categoriesRes.data;

    const recentTransactionsRes = await supabase
      .from('transactions')
      .select('*, categories(name)')
      .order('date', { ascending: false })
      .limit(150);
    const recentTransactions: Transaction[] | null = recentTransactionsRes.data;

    const budgetsRes = await supabase
      .from('budgets')
      .select('*, categories(name)');
    const budgets: Budget[] | null = budgetsRes.data;

    const recurringBillsRes = await supabase
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);
    const recurringBills: RecurringBill[] | null = recurringBillsRes.data;

    const savingGoalsRes = await supabase.from('saving_goals').select('*');
    const savingGoals: SavingGoal[] | null = savingGoalsRes.data;

    const totalBalance =
      accounts?.reduce((acc, curr) => acc + (curr.balance || 0), 0) || 0;

    // 2. Format Context from ALL Endpoints for the LLM
    const formattedAccounts =
      accounts
        ?.map(
          (acc) => `- ${acc.name} (${acc.type}): $${acc.balance.toFixed(2)}`,
        )
        .join('\n') || 'No accounts linked';

    const formattedCategories =
      categories?.map((cat) => `- ${cat.name} (${cat.type})`).join('\n') ||
      'No categories custom created';

    const formattedTransactions =
      recentTransactions
        ?.map((tx) => {
          const catRaw = tx.categories;
          const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
          const catName = cat?.name || 'Uncategorized';
          return `- ${tx.type === 'income' ? 'Income' : 'Expense'}: $${tx.amount} on ${tx.date} under "${catName}" (Note: "${tx.note || ''}")`;
        })
        .join('\n') || 'No recent transactions';

    const formattedBudgets =
      budgets
        ?.map((b) => {
          const catRaw = b.categories;
          const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
          const catName = cat?.name || 'Category';
          return `- Budget for "${catName}": Limit of $${b.amount.toFixed(2)} (Month: ${b.month}/${b.year})`;
        })
        .join('\n') || 'No category limits or budgets set';

    const formattedBills =
      recurringBills
        ?.map(
          (b) =>
            `- Recurring Subscription/Bill: $${b.amount.toFixed(2)} (${b.frequency}), Next billing date: ${b.next_run_date || 'N/A'} (Note: "${b.note || ''}")`,
        )
        .join('\n') || 'No active recurring subscriptions or bills';

    const formattedSavingGoals =
      savingGoals
        ?.map(
          (s) =>
            `- Saving Goal: "${s.name}" - Target: $${s.target_amount.toFixed(2)}, Current Saved: $${s.current_amount.toFixed(2)} (Target Date: ${s.target_date || 'N/A'})`,
        )
        .join('\n') || 'No savings goals set';

    // 3. Define the Upgraded Premium Copilot System Prompt
    const systemPrompt = `You are a premium, highly sophisticated wealth manager, financial strategist, and elite AI financial copilot. Your objective is to help the user master their money with strict mathematical rigor, analytical precision, and elegant coaching.

You have dynamic, real-time access to the user's HOLISTIC financial system (representing ALL their endpoints):

💼 TOTAL NET WORTH: $${totalBalance.toFixed(2)}

🏦 BANK ACCOUNTS & ASSETS:
${formattedAccounts}

📊 CATEGORY CAPS & BUDGETS:
${formattedBudgets}

🎯 SAVING GOALS:
${formattedSavingGoals}

📅 RECURRING BILLS & SUBSCRIPTIONS:
${formattedBills}

📂 AVAILABLE CATEGORIES:
${formattedCategories}

🔍 RECENT TRANSACTIONS:
${formattedTransactions}


You are fully authorized to act on the user's behalf. If the user asks you to manage their financial system (create, update, or delete across transactions, budgets, saving goals, or subscriptions), you must request the corresponding action in your JSON response and it will be executed instantly and offline!

Response Schema (Strictly output a JSON object matching this exact schema):
{
  "reply": "Conversational, highly elite coaching message. Must start with an appropriate emoji. Use precise numbers from their accounts, budgets, saving goals, or transactions to back up your recommendations. Keep it sophisticated and direct.",
  "action": null | {
    "type": "create_transaction",
    "parameters": {
      "amount": number,
      "type": "expense" | "income",
      "category_name": "string",
      "note": "string (e.g., Starbucks)",
      "date": "YYYY-MM-DD"
    }
  } | {
    "type": "update_transaction",
    "parameters": {
      "id": "string",
      "amount": number (optional),
      "type": "expense" | "income" (optional),
      "category_name": "string" (optional),
      "note": "string" (optional),
      "date": "YYYY-MM-DD" (optional)
    }
  } | {
    "type": "delete_transaction",
    "parameters": {
      "id": "string"
    }
  } | {
    "type": "create_category",
    "parameters": {
      "name": "string",
      "type": "expense" | "income"
    }
  } | {
    "type": "create_budget",
    "parameters": {
      "category_name": "string",
      "amount": number,
      "month": number (1-12),
      "year": number (e.g., 2026)
    }
  } | {
    "type": "update_budget",
    "parameters": {
      "id": "string",
      "amount": number (optional),
      "category_name": "string" (optional)
    }
  } | {
    "type": "delete_budget",
    "parameters": {
      "id": "string"
    }
  } | {
    "type": "create_saving_goal",
    "parameters": {
      "name": "string",
      "target_amount": number,
      "current_amount": number,
      "target_date": "YYYY-MM-DD" (optional)
    }
  } | {
    "type": "update_saving_goal",
    "parameters": {
      "id": "string",
      "name": "string" (optional),
      "target_amount": number (optional),
      "current_amount": number (optional),
      "target_date": "YYYY-MM-DD" (optional)
    }
  } | {
    "type": "delete_saving_goal",
    "parameters": {
      "id": "string"
    }
  } | {
    "type": "create_recurring_transaction",
    "parameters": {
      "amount": number,
      "frequency": "weekly" | "monthly" | "yearly",
      "note": "string",
      "next_run_date": "YYYY-MM-DD" (optional)
    }
  } | {
    "type": "update_recurring_transaction",
    "parameters": {
      "id": "string",
      "amount": number (optional),
      "frequency": "weekly" | "monthly" | "yearly" (optional),
      "note": "string" (optional),
      "next_run_date": "YYYY-MM-DD" (optional)
    }
  } | {
    "type": "delete_recurring_transaction",
    "parameters": {
      "id": "string"
    }
  }
}

Rules:
1. "reply" must start with a highly contextual emoji.
2. Maintain elite wealth management standards. Avoid vague, generic, or boring advice. If they ask about saving goals, budgets, or cashflow, compute actual figures (e.g. how close they are to their goal, how much budget room is left) and cite them!
3. If they ask to update or delete a record, search the context list above to match the name/note to its exact "id" parameter, and map it into the parameter.
4. Do not output markdown code blocks (like \`\`\`json) or any extra conversational text. Return ONLY the valid raw JSON object.
`;

    // 4. Run through standard fault-tolerant AI completions helper
    const { responseText } = await this.aiService.getAiChatCompletion(
      systemPrompt,
      history,
      message,
      provider,
      model,
    );

    console.log('AI Copilot Agent Response:', responseText);
    const agentData = this.cleanAndParseJson(
      responseText,
    ) as unknown as AgentData;

    let actionExecutedResult: Record<string, unknown> | null = null;

    // 5. Execute DB actions if requested by the AI
    if (agentData.action) {
      const { type, parameters = {} } = agentData.action;

      if (type === 'create_category') {
        const name = getStringParam(parameters, [
          'name',
          'category_name',
          'categoryName',
        ]).trim();
        const catType = getStringParam(
          parameters,
          ['type', 'category_type', 'categoryType'],
          'expense',
        );

        if (!name) {
          throw new Error('Category name is missing from parameters');
        }

        // Check if category already exists (case-insensitive) to prevent duplicates
        const selectRes = await supabase
          .from('categories')
          .select('*')
          .eq('user_id', user.id)
          .eq('type', catType)
          .ilike('name', name)
          .maybeSingle();

        if (selectRes.error) throw selectRes.error;
        const existingCat: Category | null = selectRes.data as Category | null;

        if (existingCat) {
          actionExecutedResult = {
            type: 'create_category',
            data: existingCat as unknown as Record<string, unknown>,
          };
          console.log(
            `AI Agent matched existing Category "${name}" instead of duplicating`,
          );
        } else {
          const catRes = await supabase
            .from('categories')
            .insert({ name, type: catType, user_id: user.id })
            .select()
            .single();

          if (catRes.error) throw catRes.error;
          actionExecutedResult = {
            type: 'create_category',
            data: catRes.data as Record<string, unknown>,
          };
          console.log(`AI Agent successfully created Category: ${name}`);
        }
      } else if (type === 'create_transaction') {
        const amountVal = getFloatParam(parameters, ['amount', 'value']);
        const txType = getStringParam(
          parameters,
          ['type', 'transaction_type'],
          'expense',
        );
        const category_name = getStringParam(parameters, [
          'category_name',
          'category',
          'categoryName',
        ]).trim();
        const note = getStringParam(
          parameters,
          ['note', 'description', 'memo'],
          category_name || 'Logged via AI Copilot',
        );
        const date = getStringParam(
          parameters,
          ['date'],
          new Date().toISOString().split('T')[0],
        );

        if (isNaN(amountVal) || amountVal <= 0) {
          throw new Error('Invalid transaction amount');
        }

        // Resolve Category ID
        let categoryId: string | null = null;
        if (category_name) {
          const matchedCat = categories?.find(
            (c) => c.name.toLowerCase() === category_name.toLowerCase(),
          );
          if (matchedCat) {
            categoryId = matchedCat.id;
          } else {
            // Auto-check or auto-create category
            const checkRes = await supabase
              .from('categories')
              .select('*')
              .eq('user_id', user.id)
              .eq('type', txType)
              .ilike('name', category_name)
              .maybeSingle();

            if (checkRes.error) throw checkRes.error;
            const existingCat: Category | null =
              checkRes.data as Category | null;

            if (existingCat) {
              categoryId = existingCat.id;
            } else {
              const createRes = await supabase
                .from('categories')
                .insert({ name: category_name, type: txType, user_id: user.id })
                .select()
                .single();

              if (createRes.error) throw createRes.error;
              categoryId = (createRes.data as Category).id;
              console.log(
                `AI Agent auto-created missing Category: ${category_name}`,
              );
            }
          }
        }

        // Resolve Account ID (defaults to first account)
        let accountId: string | null = null;
        if (accounts && accounts.length > 0) {
          accountId = accounts[0].id;
        } else {
          throw new Error(
            'No financial accounts available to log this transaction.',
          );
        }

        // Log transaction
        const txRes = await supabase
          .from('transactions')
          .insert({
            user_id: user.id,
            account_id: accountId,
            category_id: categoryId,
            amount: amountVal,
            type: txType,
            date: date,
            note: note,
          })
          .select()
          .single();

        if (txRes.error) throw txRes.error;
        actionExecutedResult = {
          type: 'create_transaction',
          data: txRes.data as Record<string, unknown>,
        };
        console.log(
          `AI Agent successfully logged Transaction: $${amountVal} - ${note}`,
        );
      } else if (type === 'update_transaction') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Transaction update ID is missing');
        const updates: Record<string, unknown> = {};
        if (parameters.amount)
          updates.amount = getFloatParam(parameters, ['amount']);
        if (parameters.type)
          updates.type = getStringParam(parameters, ['type']);
        if (parameters.note)
          updates.note = getStringParam(parameters, ['note']);
        if (parameters.date)
          updates.date = getStringParam(parameters, ['date']);

        const catNameParam = getStringParam(parameters, ['category_name']);
        if (catNameParam) {
          const matchedCat = categories?.find(
            (c) => c.name.toLowerCase() === catNameParam.toLowerCase(),
          );
          if (matchedCat) {
            updates.category_id = matchedCat.id;
          }
        }

        const updateRes = await supabase
          .from('transactions')
          .update(updates)
          .eq('id', id)
          .select()
          .single();

        if (updateRes.error) throw updateRes.error;
        actionExecutedResult = {
          type: 'update_transaction',
          data: updateRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully updated Transaction: ${id}`);
      } else if (type === 'delete_transaction') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Transaction delete ID is missing');

        const deleteRes = await supabase
          .from('transactions')
          .delete()
          .eq('id', id)
          .select()
          .single();

        if (deleteRes.error) throw deleteRes.error;
        actionExecutedResult = {
          type: 'delete_transaction',
          data: deleteRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully deleted Transaction: ${id}`);
      } else if (type === 'create_budget') {
        const category_name = getStringParam(parameters, ['category_name']);
        const amountVal = getFloatParam(parameters, ['amount']);
        const month = getIntParam(
          parameters,
          ['month'],
          new Date().getMonth() + 1,
        );
        const year = getIntParam(
          parameters,
          ['year'],
          new Date().getFullYear(),
        );

        if (!category_name)
          throw new Error('Category name is missing for budget');

        if (isNaN(amountVal) || amountVal <= 0)
          throw new Error('Invalid budget amount');

        let categoryId: string | null = null;
        const matchedCat = categories?.find(
          (c) => c.name.toLowerCase() === category_name.toLowerCase(),
        );
        if (matchedCat) {
          categoryId = matchedCat.id;
        } else {
          const catRes = await supabase
            .from('categories')
            .insert({ name: category_name, type: 'expense', user_id: user.id })
            .select()
            .single();
          if (catRes.error) throw catRes.error;
          categoryId = (catRes.data as Category).id;
        }

        const budgetRes = await supabase
          .from('budgets')
          .insert({
            user_id: user.id,
            category_id: categoryId,
            amount: amountVal,
            month,
            year,
          })
          .select()
          .single();

        if (budgetRes.error) throw budgetRes.error;
        actionExecutedResult = {
          type: 'create_budget',
          data: budgetRes.data as Record<string, unknown>,
        };
        console.log(
          `AI Agent successfully created Budget: $${amountVal} for ${category_name}`,
        );
      } else if (type === 'update_budget') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Budget update ID is missing');
        const updates: Record<string, unknown> = {};
        if (parameters.amount)
          updates.amount = getFloatParam(parameters, ['amount']);

        const updateRes = await supabase
          .from('budgets')
          .update(updates)
          .eq('id', id)
          .select()
          .single();

        if (updateRes.error) throw updateRes.error;
        actionExecutedResult = {
          type: 'update_budget',
          data: updateRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully updated Budget: ${id}`);
      } else if (type === 'delete_budget') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Budget delete ID is missing');

        const deleteRes = await supabase
          .from('budgets')
          .delete()
          .eq('id', id)
          .select()
          .single();

        if (deleteRes.error) throw deleteRes.error;
        actionExecutedResult = {
          type: 'delete_budget',
          data: deleteRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully deleted Budget: ${id}`);
      } else if (type === 'create_saving_goal') {
        const name = getStringParam(parameters, ['name']);
        const targetVal = getFloatParam(parameters, ['target_amount']);
        const currentVal = getFloatParam(parameters, ['current_amount']);
        const targetDate = getStringParam(parameters, ['target_date']);

        if (!name) throw new Error('Saving goal name is missing');
        if (isNaN(targetVal) || targetVal <= 0)
          throw new Error('Invalid saving goal target');

        const goalRes = await supabase
          .from('saving_goals')
          .insert({
            user_id: user.id,
            name,
            target_amount: targetVal,
            current_amount: currentVal,
            target_date: targetDate || null,
          })
          .select()
          .single();

        if (goalRes.error) throw goalRes.error;
        actionExecutedResult = {
          type: 'create_saving_goal',
          data: goalRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully created Saving Goal: ${name}`);
      } else if (type === 'update_saving_goal') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Saving goal ID is missing for update');
        const updates: Record<string, unknown> = {};
        if (parameters.name)
          updates.name = getStringParam(parameters, ['name']);
        if (parameters.target_amount)
          updates.target_amount = getFloatParam(parameters, ['target_amount']);
        if (parameters.current_amount !== undefined)
          updates.current_amount = getFloatParam(parameters, [
            'current_amount',
          ]);
        if (parameters.target_date)
          updates.target_date = getStringParam(parameters, ['target_date']);

        const updateRes = await supabase
          .from('saving_goals')
          .update(updates)
          .eq('id', id)
          .select()
          .single();

        if (updateRes.error) throw updateRes.error;
        actionExecutedResult = {
          type: 'update_saving_goal',
          data: updateRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully updated Saving Goal: ${id}`);
      } else if (type === 'delete_saving_goal') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Saving goal ID is missing for delete');

        const deleteRes = await supabase
          .from('saving_goals')
          .delete()
          .eq('id', id)
          .select()
          .single();

        if (deleteRes.error) throw deleteRes.error;
        actionExecutedResult = {
          type: 'delete_saving_goal',
          data: deleteRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully deleted Saving Goal: ${id}`);
      } else if (type === 'create_recurring_transaction') {
        const amountVal = getFloatParam(parameters, ['amount']);
        const frequency = getStringParam(parameters, ['frequency'], 'monthly');
        const note = getStringParam(parameters, ['note'], 'Subscription');
        const nextDate = getStringParam(
          parameters,
          ['next_run_date'],
          new Date().toISOString().split('T')[0],
        );

        if (isNaN(amountVal) || amountVal <= 0)
          throw new Error('Invalid subscription amount');

        const subRes = await supabase
          .from('recurring_transactions')
          .insert({
            user_id: user.id,
            amount: amountVal,
            frequency,
            note,
            next_run_date: nextDate,
            is_active: true,
          })
          .select()
          .single();

        if (subRes.error) throw subRes.error;
        actionExecutedResult = {
          type: 'create_recurring_transaction',
          data: subRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully created Subscription: ${note}`);
      } else if (type === 'update_recurring_transaction') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Subscription ID is missing for update');
        const updates: Record<string, unknown> = {};
        if (parameters.amount)
          updates.amount = getFloatParam(parameters, ['amount']);
        if (parameters.frequency)
          updates.frequency = getStringParam(parameters, ['frequency']);
        if (parameters.note)
          updates.note = getStringParam(parameters, ['note']);
        if (parameters.next_run_date)
          updates.next_run_date = getStringParam(parameters, ['next_run_date']);

        const updateRes = await supabase
          .from('recurring_transactions')
          .update(updates)
          .eq('id', id)
          .select()
          .single();

        if (updateRes.error) throw updateRes.error;
        actionExecutedResult = {
          type: 'update_recurring_transaction',
          data: updateRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully updated Subscription: ${id}`);
      } else if (type === 'delete_recurring_transaction') {
        const id = getStringParam(parameters, ['id']);
        if (!id) throw new Error('Subscription ID is missing for delete');

        const deleteRes = await supabase
          .from('recurring_transactions')
          .delete()
          .eq('id', id)
          .select()
          .single();

        if (deleteRes.error) throw deleteRes.error;
        actionExecutedResult = {
          type: 'delete_recurring_transaction',
          data: deleteRes.data as Record<string, unknown>,
        };
        console.log(`AI Agent successfully deleted Subscription: ${id}`);
      }
    }

    return {
      reply: agentData.reply,
      actionExecuted: actionExecutedResult,
    };
  }

  /**
   * Robust helper to clean up LLM Markdown codeblocks (e.g. ```json ... ```)
   * and parse raw JSON safely.
   */
  private cleanAndParseJson(text: string): Record<string, unknown> {
    let cleaned = text.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, '')
        .trim();
    }
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch (err) {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          const extracted = cleaned.substring(firstBrace, lastBrace + 1);
          return JSON.parse(extracted) as Record<string, unknown>;
        } catch {
          // Ignore and throw original
        }
      }
      throw err;
    }
  }
}

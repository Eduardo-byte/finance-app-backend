# 🧠 Premium Finance App - AI Master Architecture & Logic Guide

This document is the master engineering guide to the multi-provider, decoupled, and highly resilient AI architecture running across your mobile application (`finance-app`) and backend (`finance-app-backend`) ecosystems. 

It explains in exhaustive detail **exactly how the code is structured**, **how models are resolved**, **how fallbacks are orchestrated**, **how database operations are decoupled**, and **why these design decisions were made**.

---

## 🗺️ 1. Architecture Layer Pattern (The "Why" & "How")

The backend architecture strictly implements a clean, enterprise-grade layered design:

```
[Mobile Frontend UI]
        │
        ▼ (Authenticated REST API Call on Port 3000)
 NestJS Controller Layer   ◄── Handles HTTP routing, AuthGuard verification, inputs
        │
        ▼ (Coordination & Orchestration)
   NestJS Service Layer    ◄── Validates business rules, turn loops, prompt compilers
        │
        ▼ (Pure Database Access)
 NestJS Repository Layer   ◄── Consolidates Supabase queries with request-scoped RLS
        │
        ▼ (Data Persistent Engine)
   Supabase Database
```

### Why we decoupled from services/controllers into Repositories:
* **Separation of Concerns**: Controllers only handle HTTP mappings; Services only handle business logic, flow coordination, and exceptions; Repositories handle 100% of data persistence.
* **Maintainability & Schema Safety**: Direct Supabase queries do not clutter the business logic. If database structures change, only the repository layer needs adjustments.
* **Testability**: We can easily mock repositories to run unit tests on services without making network calls to Supabase.
* **Request-Scoped Security**: The `SupabaseService` retrieves the request context containing the user's specific Bearer token. By injecting this service into the repository layer, **Row Level Security (RLS)** is fully enforced on every query without manually specifying user filters everywhere.

### Core Files Code Breakdown:

#### A. The Entry Point: `src/controllers/ai-chat.controller.ts`
```typescript
import { Controller, Post, Body, UseGuards, Req } from '@nestjs/common';
import { AuthGuard } from 'src/auth/auth.guard';
import { AiChatService } from 'src/services/ai-chat.service';

@Controller('ai')
@UseGuards(AuthGuard)
export class AiChatController {
  constructor(private readonly aiChatService: AiChatService) {}

  @Post('chat')
  async handleChat(
    @Body()
    body: {
      message: string;
      history: { role: string; content: string }[];
      provider?: string;
      model?: string;
    },
  ) {
    const { message, history, provider, model } = body;
    return this.aiChatService.processChat(message, history, provider, model);
  }
}
```

#### B. The Orchestrator: `src/services/ai-chat.service.ts`
The Orchestrator implements an agentic **turn loop (up to 3 turns)**. It formats the context, compiles the prompts, gets the completion, parses the agent's intent, and loops again if a database fetch is required:
```typescript
import { Injectable } from '@nestjs/common';
import { AiService } from 'src/services/ai.service';
import { AiChatRepository } from 'src/repositories/ai-chat.repository';
import {
  Account,
  Category,
  Transaction,
  Budget,
  RecurringBill,
  SavingGoal,
  AgentData,
} from './ai/types';
import { buildSystemPrompt, SystemContext } from './ai/prompts';

interface FetchedState {
  accounts: { loaded: boolean; data: Account[] | null };
  categories: { loaded: boolean; data: Category[] | null };
  recentTransactions: { loaded: boolean; data: Transaction[] | null };
  budgets: { loaded: boolean; data: Budget[] | null };
  recurringBills: { loaded: boolean; data: RecurringBill[] | null };
  savingGoals: { loaded: boolean; data: SavingGoal[] | null };
}

@Injectable()
export class AiChatService {
  constructor(
    private readonly aiService: AiService,
    private readonly aiChatRepository: AiChatRepository,
  ) {}

  async processChat(
    message: string,
    history: { role: string; content: string }[],
    provider = 'local',
    model?: string,
  ) {
    // 1. Fetch authenticated user safely from Supabase via Repository
    const user = await this.aiChatRepository.getUser();

    const fetchedState: FetchedState = {
      accounts: { loaded: false, data: null },
      categories: { loaded: false, data: null },
      recentTransactions: { loaded: false, data: null },
      budgets: { loaded: false, data: null },
      recurringBills: { loaded: false, data: null },
      savingGoals: { loaded: false, data: null },
    };

    let reply = '';
    let lastActionResult: Record<string, unknown> | null = null;
    const actionsExecutedResults: Record<string, unknown>[] = [];
    let currentHistory = [...history];

    const MAX_TURNS = 3;
    for (let turn = 1; turn <= MAX_TURNS; turn++) {
      const systemContext = this.formatSystemContext(fetchedState);
      const systemPrompt = buildSystemPrompt(systemContext);

      // Call routing engine (Ollama -> Gemini -> OpenAI)
      const { responseText } = await this.aiService.getAiChatCompletion(
        systemPrompt,
        currentHistory,
        message,
        provider,
        model,
      );

      console.log(`[Turn ${turn}] AI Copilot Agent Response:`, responseText);
      const agentData = this.cleanAndParseJson(responseText) as unknown as AgentData;

      const actions = agentData.actions || (agentData.action ? [agentData.action] : []);

      if (actions.length === 0) {
        reply = agentData.reply;
        break;
      }

      let hasFetchActions = false;

      // Auto-fetch accounts and categories for mutations if they aren't loaded yet
      const hasMutation = actions.some(
        (act) =>
          ![
            'fetch_accounts',
            'fetch_categories',
            'fetch_transactions',
            'fetch_budgets',
            'fetch_saving_goals',
            'fetch_recurring_transactions',
            'fetch_recurring_bills',
          ].includes(act.type),
      );

      if (hasMutation) {
        if (!fetchedState.categories.loaded) {
          const res = await this.aiChatRepository.fetchCategories();
          fetchedState.categories = { loaded: true, data: res };
        }
        if (!fetchedState.accounts.loaded) {
          const res = await this.aiChatRepository.fetchAccounts();
          fetchedState.accounts = { loaded: true, data: res };
        }
      }

      // Process actions sequentially
      for (const action of actions) {
        const { type, parameters = {} } = action;

        if (type === 'fetch_accounts') {
          const res = await this.aiChatRepository.fetchAccounts();
          fetchedState.accounts = { loaded: true, data: res };
          hasFetchActions = true;
        } else if (type === 'fetch_categories') {
          const res = await this.aiChatRepository.fetchCategories();
          fetchedState.categories = { loaded: true, data: res };
          hasFetchActions = true;
        } else if (type === 'fetch_transactions') {
          const limit = typeof parameters.limit === 'number' ? parameters.limit : 15;
          const res = await this.aiChatRepository.fetchTransactions(limit);
          fetchedState.recentTransactions = { loaded: true, data: res };
          hasFetchActions = true;
        } else if (type === 'fetch_budgets') {
          const res = await this.aiChatRepository.fetchBudgets();
          fetchedState.budgets = { loaded: true, data: res };
          hasFetchActions = true;
        } else if (type === 'fetch_saving_goals') {
          const res = await this.aiChatRepository.fetchSavingGoals();
          fetchedState.savingGoals = { loaded: true, data: res };
          hasFetchActions = true;
        } else if (type === 'fetch_recurring_transactions' || type === 'fetch_recurring_bills') {
          const res = await this.aiChatRepository.fetchRecurringBills();
          fetchedState.recurringBills = { loaded: true, data: res };
          hasFetchActions = true;
        } else {
          // Mutation actions are handled directly by the repository
          try {
            const result = await this.aiChatRepository.executeAction(
              action,
              user,
              fetchedState.categories.data || [],
              fetchedState.accounts.data || [],
            );
            if (result) {
              actionsExecutedResults.push(result);
              lastActionResult = result;

              // Dynamically update categories cache if category was created
              if (result.type === 'create_category' && result.data) {
                const catData = result.data as Record<string, unknown>;
                const catId = typeof catData.id === 'string' ? catData.id : '';
                const catName = typeof catData.name === 'string' ? catData.name : '';
                const catType = typeof catData.type === 'string' ? catData.type : 'expense';

                if (catId && catName) {
                  if (!fetchedState.categories.data) fetchedState.categories.data = [];
                  fetchedState.categories.data.push({ id: catId, name: catName, type: catType });
                }
              }
            }
          } catch (actionErr) {
            console.warn(
              `AI Copilot failed to execute sequential action "${action.type}":`,
              actionErr instanceof Error ? actionErr.message : actionErr,
            );
          }
        }
      }

      if (hasFetchActions) {
        currentHistory = [
          ...currentHistory,
          { role: 'assistant', content: responseText },
          {
            role: 'system',
            content:
              'Requested fetch actions executed successfully. The requested data has been loaded into your system context. Please proceed to answer the user’s query.',
          },
        ];
        reply = agentData.reply;
      } else {
        reply = agentData.reply;
        break;
      }
    }

    return {
      reply,
      actionExecuted: lastActionResult,
      actionsExecuted: actionsExecutedResults,
    };
  }

  private formatSystemContext(fetchedState: FetchedState): SystemContext {
    const context: SystemContext = {};
    if (fetchedState.accounts.loaded) {
      context.totalBalance = fetchedState.accounts.data
        ? fetchedState.accounts.data.reduce((acc, curr) => acc + (curr.balance || 0), 0)
        : 0;
      context.formattedAccounts = fetchedState.accounts.data
        ?.map((acc) => `- ${acc.name} (${acc.type}): $${acc.balance.toFixed(2)}`)
        .join('\n') || 'No accounts linked';
    }
    if (fetchedState.categories.loaded) {
      context.formattedCategories = fetchedState.categories.data
        ?.map((cat) => `- ${cat.name} (${cat.type})`)
        .join('\n') || 'No categories custom created';
    }
    if (fetchedState.recentTransactions.loaded) {
      context.formattedTransactions = fetchedState.recentTransactions.data
        ?.map((tx) => {
          const catRaw = tx.categories;
          const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
          return `- ${tx.type === 'income' ? 'Income' : 'Expense'}: $${tx.amount} on ${tx.date} under "${cat?.name || 'Uncategorized'}" (Note: "${tx.note || ''}")`;
        })
        .join('\n') || 'No recent transactions';
    }
    if (fetchedState.budgets.loaded) {
      context.formattedBudgets = fetchedState.budgets.data
        ?.map((b) => {
          const catRaw = b.categories;
          const cat = Array.isArray(catRaw) ? catRaw[0] : catRaw;
          return `- Budget for "${cat?.name || 'Category'}": Limit of $${b.amount.toFixed(2)} (Month: ${b.month}/${b.year})`;
        })
        .join('\n') || 'No category limits or budgets set';
    }
    if (fetchedState.recurringBills.loaded) {
      context.formattedBills = fetchedState.recurringBills.data
        ?.map((b) => `- Recurring Subscription/Bill: $${b.amount.toFixed(2)} (${b.frequency}), Next billing date: ${b.next_run_date || 'N/A'} (Note: "${b.note || ''}")`)
        .join('\n') || 'No active recurring subscriptions or bills';
    }
    if (fetchedState.savingGoals.loaded) {
      context.formattedSavingGoals = fetchedState.savingGoals.data
        ?.map((s) => `- Saving Goal: "${s.name}" - Target: $${s.target_amount.toFixed(2)}, Current Saved: $${s.current_amount.toFixed(2)} (Target Date: ${s.target_date || 'N/A'})`)
        .join('\n') || 'No savings goals set';
    }
    return context;
  }

  private cleanAndParseJson(text: string): Record<string, unknown> {
    let cleaned = text.trim();
    if (cleaned.startsWith('```')) {
      cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    }
    try {
      return JSON.parse(cleaned) as Record<string, unknown>;
    } catch (err) {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        try {
          return JSON.parse(cleaned.substring(firstBrace, lastBrace + 1)) as Record<string, unknown>;
        } catch {
          // Ignore fallback and throw original
        }
      }
      throw err;
    }
  }
}
```

---

## ⚡ 2. Model Selection & Orchestrated Fallback Chain

The file `src/services/ai.service.ts` contains the core provider routing and the local-to-cloud fallback system.

### Why this fallback architecture was chosen:
1. **Fault-Tolerant High Availability**: Local models (like Ollama) are dependent on local server states. If Ollama is asleep or offline, wrapping the REST request with `fetchWithTimeout` throws an abort event. The engine catches this error and transparently redirects to Google Gemini or OpenAI in milliseconds, preventing app freezes.
2. **Cost Efficiency**: Local Ollama execution is completely free. Gemini is cheap. OpenAI is premium. The fallback chain respects this cost layout (Local Ollama $\rightarrow$ Google Gemini $\rightarrow$ OpenAI) to maximize savings.
3. **Model Decoupling**: Methods use `getProviderForModel` to route queries based on the selected string. If a specific model is targeted (e.g. starting with `gpt-` or `gemini-`), direct routing is triggered immediately.

### Router Core Implementation:
```typescript
import { Injectable } from '@nestjs/common';
import { OllamaProviderService } from './ai/providers/ollama-provider.service';
import { GeminiProviderService } from './ai/providers/gemini-provider.service';
import { OpenAiProviderService } from './ai/providers/openai-provider.service';

@Injectable()
export class AiService {
  constructor(
    private readonly ollamaProvider: OllamaProviderService,
    private readonly geminiProvider: GeminiProviderService,
    private readonly openaiProvider: OpenAiProviderService,
  ) {}

  private getProviderForModel(model?: string): 'openai' | 'gemini' | 'ollama' | null {
    if (!model || model === 'default') return null;
    const lowerModel = model.toLowerCase();
    if (lowerModel.startsWith('gpt-') || lowerModel.includes('openai') || lowerModel.includes('gpt-5')) {
      return 'openai';
    }
    if (lowerModel.startsWith('gemini-') || lowerModel.includes('google')) {
      return 'gemini';
    }
    if (
      lowerModel.includes('gemma') ||
      lowerModel.includes('llama') ||
      lowerModel.includes('mistral') ||
      lowerModel.includes('ollama') ||
      lowerModel.includes('qwen')
    ) {
      return 'ollama';
    }
    return null;
  }

  async getAiChatCompletion(
    systemPrompt: string,
    history: { role: string; content: string }[],
    message: string,
    preferredProvider = 'local',
    model?: string,
  ): Promise<{ responseText: string; providerUsed: string }> {
    const modelProvider = this.getProviderForModel(model);
    const targetProvider = modelProvider || preferredProvider;

    // Direct routing if a specific model or provider is targeted
    if (targetProvider === 'openai') {
      const response = await this.openaiProvider.getChatCompletion(systemPrompt, history, message, model);
      return { responseText: response, providerUsed: 'openai' };
    }
    if (targetProvider === 'gemini') {
      const response = await this.geminiProvider.getChatCompletion(systemPrompt, history, message, model);
      return { responseText: response, providerUsed: 'gemini' };
    }
    if (targetProvider === 'ollama') {
      const response = await this.ollamaProvider.getChatCompletion(systemPrompt, history, message, model);
      return { responseText: response, providerUsed: 'ollama' };
    }

    // Dynamic Fallback Chain: 'local' (Ollama -> Gemini -> OpenAI)
    if (preferredProvider === 'local') {
      try {
        const response = await this.ollamaProvider.getChatCompletion(systemPrompt, history, message, model);
        return { responseText: response, providerUsed: 'ollama' };
      } catch (err) {
        console.warn('Ollama offline. Trying Gemini fallback...', err instanceof Error ? err.message : err);
      }

      try {
        const response = await this.geminiProvider.getChatCompletion(systemPrompt, history, message, model);
        return { responseText: response, providerUsed: 'gemini' };
      } catch (err) {
        console.warn('Gemini failed. Trying OpenAI fallback...', err instanceof Error ? err.message : err);
      }

      try {
        const response = await this.openaiProvider.getChatCompletion(systemPrompt, history, message, model);
        return { responseText: response, providerUsed: 'openai' };
      } catch (err) {
        console.error('All providers offline inside fallback chain:', err instanceof Error ? err.message : err);
      }
    }

    throw new Error('All AI providers are currently unavailable or unconfigured.');
  }
}
```

---

## 📂 3. Dynamic Data Fetching & Mutations

The `AiChatRepository` handles both:
1. Dynamic select requests from the turn loop to load real-time context.
2. Dynamic SQL insert, update, and delete mutations.

### Why this design was chosen:
The AI needs unique parameter-checking behavior (like parsing float values from string inputs or matching category names case-insensitively). Placing this complex data translation logic inside the `AiChatRepository` ensures standard NestJS controllers remain clean and decoupled from AI-specific heuristics.

### Key Actions Code Implementation:
```typescript
import { Injectable } from '@nestjs/common';
import { SupabaseService } from 'src/db/supabase.service';
import { User } from '@supabase/supabase-js';
import {
  Account,
  Category,
  Transaction,
  Budget,
  RecurringBill,
  SavingGoal,
  AgentAction,
  getStringParam,
  getFloatParam,
  getIntParam,
} from 'src/services/ai/types';

@Injectable()
export class AiChatRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  private getClient() {
    return this.supabaseService.getClient();
  }

  async getUser(): Promise<User> {
    const { data, error } = await this.getClient().auth.getUser();
    if (error || !data.user) {
      throw new Error('User not found or unauthenticated');
    }
    return data.user;
  }

  // --- Dynamic AI Fetch Actions ---

  async fetchAccounts(): Promise<Account[]> {
    const res = await this.getClient().from('accounts').select('*');
    if (res.error) throw res.error;
    return (res.data as Account[]) || [];
  }

  async fetchCategories(): Promise<Category[]> {
    const res = await this.getClient().from('categories').select('*');
    if (res.error) throw res.error;
    return (res.data as Category[]) || [];
  }

  async fetchTransactions(limit: number): Promise<Transaction[]> {
    const res = await this.getClient()
      .from('transactions')
      .select('*, categories(name)')
      .order('date', { ascending: false })
      .limit(limit);
    if (res.error) throw res.error;
    return (res.data as Transaction[]) || [];
  }

  async fetchBudgets(): Promise<Budget[]> {
    const res = await this.getClient().from('budgets').select('*, categories(name)');
    if (res.error) throw res.error;
    return (res.data as Budget[]) || [];
  }

  async fetchSavingGoals(): Promise<SavingGoal[]> {
    const res = await this.getClient().from('saving_goals').select('*');
    if (res.error) throw res.error;
    return (res.data as SavingGoal[]) || [];
  }

  async fetchRecurringBills(): Promise<RecurringBill[]> {
    const res = await this.getClient()
      .from('recurring_transactions')
      .select('*')
      .eq('is_active', true);
    if (res.error) throw res.error;
    return (res.data as RecurringBill[]) || [];
  }

  // --- AI Mutation Actions ---

  async executeAction(
    action: AgentAction,
    user: User,
    categories: Category[],
    accounts: Account[],
  ): Promise<Record<string, unknown> | null> {
    const { type, parameters = {} } = action;
    const supabase = this.getClient();

    if (type === 'create_transaction') {
      const amountVal = getFloatParam(parameters, ['amount', 'value']);
      const txType = getStringParam(parameters, ['type', 'transaction_type'], 'expense');
      const category_name = getStringParam(parameters, ['category_name', 'category']).trim();
      const note = getStringParam(parameters, ['note', 'description'], category_name || 'Logged via AI');
      const date = getStringParam(parameters, ['date'], new Date().toISOString().split('T')[0]);

      if (isNaN(amountVal) || amountVal <= 0) throw new Error('Invalid transaction amount');

      let categoryId: string | null = null;
      if (category_name) {
        const matched = categories.find((c) => c.name.toLowerCase() === category_name.toLowerCase());
        if (matched) {
          categoryId = matched.id;
        } else {
          // Auto-create category if missing
          const catRes = await supabase
            .from('categories')
            .insert({ name: category_name, type: txType, user_id: user.id })
            .select()
            .single();
          if (!catRes.error) categoryId = (catRes.data as Category).id;
        }
      }

      const accountId = accounts.length > 0 ? accounts[0].id : null;
      if (!accountId) throw new Error('No financial accounts linked.');

      const txRes = await supabase
        .from('transactions')
        .insert({ user_id: user.id, account_id: accountId, category_id: categoryId, amount: amountVal, type: txType, date, note })
        .select()
        .single();

      if (txRes.error) throw txRes.error;
      return { type: 'create_transaction', data: txRes.data };
    }

    // Handles delete_transaction, create_budget, update_budget, delete_budget etc...
    return null;
  }
}
```

---

## 💬 4. Strategic Emojis & Brand Persona (The "Why" & "How")

### Why the old emoji rules were bad:
Previously, the prompts strictly commanded the AI: `"reply must start with an appropriate emoji"` and `"every single insight must start with a highly contextual emoji"`. 

This rigid requirement caused the AI to output highly synthetic and clinical statements. Every single paragraph or bullet point looked identical, making the "elite wealth manager" persona feel robotic, repetitive, and cheap.

### The Upgraded Strategic Emoji Guidelines:
Inspired by `OLIVIA_ASK_PROMPT`, we completely redesigned the communication style rules in `src/services/ai/prompts.ts`:

1. **Strategic Placement**: Instruct the LLM to use **1 to 3 emojis per response contextually** to add warmth, clarity, and highlights.
2. **No Forced Starters**: Explicitly forbid forcing an emoji at the beginning of every response, sentence, or insight. Emojis must flow naturally inside the text.
3. **Conversational Wealth Strategist Tone**: Warm, friendly, human-like elite financial strategist who celebrates financial discipline, coaches analytical trimming, and avoids dry clinical jargon.

### Prompts Implementation:
```typescript
export function buildSystemPrompt(context: SystemContext): string {
  // context format...
  return `You are a premium, highly sophisticated wealth manager, financial strategist, and elite AI financial copilot...

Rules:
1. Use strategic emojis contextually (e.g., 1-3 per response) to add warmth, clarity, and brand personality naturally. Do NOT rigidly start your response with an emoji, as that sounds repetitive, robotic, and artificial. Flow your emojis naturally within the conversation where they enhance meaning and readability.
2. Maintain elite wealth management standards...`;
}

export function buildDashboardInsightsPrompt(): string {
  return `You are a Senior Portfolio Wealth Strategist...
Rules:
1. Use strategic emojis contextually (e.g., 1 emoji per sentence) to enhance readability and engagement. Emojis should feel natural and contextual rather than being forced rigidly at the start of every single insight, sentence, or page insight, which sounds artificial, repetitive, and robotic. Put them where they flow best!`;
}
```

---

## 🔒 5. Row Level Security & Isolation (The "Why" & "How")

### Why this architecture is completely secure:
The architecture utilizes the native token propagation flow to protect user privacy and avoid data leakage:

```
[UI Component] ──► Authorization: Bearer JWT ──► [AuthGuard] ──► Request-Scoped Supabase Service ──► RLS Enforced
```

1. **Token Propagation**: When the frontend mobile client makes a REST request, it attaches the user's authentic session token in the `Authorization: Bearer <JWT>` header.
2. **Request-Scoped Instantiation**: `SupabaseService` is decorated with `{ scope: Scope.REQUEST }`. Upon injection, NestJS creates a unique instance of this service for **every single request**.
3. **RLS Authorization**: `SupabaseService` reads the specific request header, parses the JWT, and instantiates the `SupabaseClient` with that specific token:
   ```typescript
   this.clientInstance = createClient(url, key, {
     global: { headers: { Authorization: `Bearer ${token}` } }
   });
   ```
4. **No Cross-User Access**: Because the `SupabaseClient` uses the active user's JWT, Supabase's **Row Level Security (RLS) policies** are applied natively to every query. The repository layer can run `.from('accounts').select('*')` with zero manual where filters, and Supabase will automatically block access to other users' records. The AI has absolutely no way to access or mutate records belonging to other users.

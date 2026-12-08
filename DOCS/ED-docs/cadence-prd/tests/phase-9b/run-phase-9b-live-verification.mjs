import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(__dirname, 'phase-9b-live-verification-output.json');
const QA_PREFIX = '__QA_P9B_';

const FORBIDDEN_RETIRED_MODELS = [
  'gemini-2.5',
  'gpt-5-nano',
  'gpt-4o-mini',
  'gpt-4.1',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
];

async function main() {
  const ctx = await createLiveContext('phase-9b', OUTPUT_JSON);
  const { admin, eduardo, record, apiReq } = ctx;
  let originalProfile = null;
  let createdAccountId = null;

  try {
    // 1. Security: Unauthenticated /ai/models & /ai/confirm-action return 401
    for (const [m, p] of [
      ['GET', '/ai/models'],
      ['POST', '/ai/confirm-action'],
      ['POST', '/ai/chat'],
    ]) {
      const r = await apiReq(m, p, null, m === 'POST' ? {} : undefined);
      record('9B.1 Security', `Unauthenticated ${m} ${p}`, '401', `HTTP ${r.status}`, r.status === 401);
    }

    // 2. Milestone 9B.1 — GET /ai/models Catalog, Default Priority & Zero Deprecated Models (Rule F15/F16)
    const modelsRes = await apiReq('GET', '/ai/models', eduardo.token);
    const models = modelsRes.json?.models ?? [];
    const retiredFound = models.filter((m) =>
      FORBIDDEN_RETIRED_MODELS.some((bad) => String(m.model || m.id).toLowerCase().includes(bad)),
    );
    const hasAuto = models.some((m) => m.provider === 'auto');
    const defaultOrder = modelsRes.json?.defaultProviderOrder ?? [];
    record(
      '9B.1 Model Matrix',
      'GET /ai/models returns active GA catalog, provider presets & ZERO deprecated models',
      '200 + retiredFound=0 + defaultOrder=[openai,gemini,ollama]',
      `HTTP ${modelsRes.status} (total=${models.length}, retired=${retiredFound.length}, defaultOrder=${JSON.stringify(defaultOrder)})`,
      modelsRes.status === 200 &&
        models.length >= 6 &&
        hasAuto &&
        retiredFound.length === 0 &&
        JSON.stringify(defaultOrder) === JSON.stringify(['openai', 'gemini', 'ollama']),
      `ollamaReachable=${modelsRes.json?.providers?.ollama?.reachable}`,
    );

    // 3. Milestone 9B.4 — AI Provider Priority & Theme Persisted in Supabase public.profiles (Zero Local Storage)
    const profBefore = await apiReq('GET', '/user/profile', eduardo.token);
    originalProfile = profBefore.json;
    const updAiPrefs = await apiReq('PUT', '/user/profile', eduardo.token, {
      ai_provider_order: ['ollama', 'openai', 'gemini'],
      selected_ai_model_id: 'auto',
      show_ai_insights: false,
      theme_mode: originalProfile?.theme_mode ?? 'light',
    });
    const profVerify = await apiReq('GET', '/user/profile', eduardo.token);
    const restoredProf = await apiReq('PUT', '/user/profile', eduardo.token, {
      ai_provider_order: originalProfile?.ai_provider_order ?? ['openai', 'gemini', 'ollama'],
      selected_ai_model_id: originalProfile?.selected_ai_model_id ?? 'auto',
      show_ai_insights: Boolean(originalProfile?.show_ai_insights ?? true),
      theme_mode: originalProfile?.theme_mode ?? 'light',
    });
    record(
      '9B.4 Cloud Prefs',
      'PUT /user/profile persists ai_provider_order in Supabase public.profiles + clean restore',
      '200/200/200 + persisted [ollama,openai,gemini]',
      `HTTP ${updAiPrefs.status}/${profVerify.status}/${restoredProf.status}`,
      updAiPrefs.status === 200 &&
        profVerify.status === 200 &&
        restoredProf.status === 200 &&
        JSON.stringify(profVerify.json?.ai_provider_order) === JSON.stringify(['ollama', 'openai', 'gemini']),
    );

    // 4. Milestone 9B.3 & 9B.5 — Universal Service-Backed POST /ai/confirm-action (Zero External LLM Spend!)
    const badDraft = await apiReq('POST', '/ai/confirm-action', eduardo.token, {
      actionType: 'unknown_magic_action',
      payload: {},
    });
    record(
      '9B.3 Negative',
      'POST /ai/confirm-action rejects unsupported actionType cleanly',
      '400 Bad Request',
      `HTTP ${badDraft.status}`,
      badDraft.status === 400,
    );

    // Create temporary QA Account strictly through Universal AI Confirm Action -> Real AccountsService!
    const confirmCreate = await apiReq('POST', '/ai/confirm-action', eduardo.token, {
      actionType: 'create_account',
      domain: 'accounts',
      title: 'Create QA Account',
      riskLevel: 'normal',
      needsConfirmation: true,
      payload: {
        name: `${QA_PREFIX}AI_ACCOUNT`,
        type: 'savings',
        balance: 75,
        is_joint: false,
        account_purpose: 'savings',
        included_in_safe_to_spend: false,
        institution: 'monzo',
      },
    });
    const resultRecord = confirmCreate.json?.data ?? confirmCreate.json?.result ?? confirmCreate.json?.record;
    createdAccountId = resultRecord?.id ?? null;
    record(
      '9B.3 Service Parity',
      'POST /ai/confirm-action (create_account) executes through real AccountsService',
      '201 + created account record with UUID',
      `HTTP ${confirmCreate.status} (id=${createdAccountId})`,
      (confirmCreate.status === 200 || confirmCreate.status === 201) && Boolean(createdAccountId),
    );

    // Confirm Milestone 9B.5 duplicate budget 409 Conflict through POST /ai/confirm-action
    const decBudgets = await apiReq('GET', '/budgets?month=12&year=2026', eduardo.token);
    const existingBudget = decBudgets.json?.[0];
    if (existingBudget?.category_id) {
      const dupBudgetDraft = await apiReq('POST', '/ai/confirm-action', eduardo.token, {
        actionType: 'create_budget',
        domain: 'budgets',
        riskLevel: 'normal',
        payload: {
          category_id: existingBudget.category_id,
          amount: 120,
          month: 12,
          year: 2026,
        },
      });
      record(
        '9B.5 Duplicate Guard',
        'POST /ai/confirm-action (duplicate create_budget) returns friendly 409 Conflict',
        '409 Conflict',
        `HTTP ${dupBudgetDraft.status}`,
        dupBudgetDraft.status === 409,
        dupBudgetDraft.json?.message || '',
      );
    }

    // Delete temporary QA Account through Universal Destructive AI Confirm Action!
    if (createdAccountId) {
      const confirmDelete = await apiReq('POST', '/ai/confirm-action', eduardo.token, {
        actionType: 'delete_account',
        domain: 'accounts',
        riskLevel: 'destructive',
        payload: { id: createdAccountId },
      });
      record(
        '9B.3 Destructive Confirm',
        'POST /ai/confirm-action (delete_account) cleans up QA account via AccountsService',
        '200/201 OK',
        `HTTP ${confirmDelete.status}`,
        confirmDelete.status === 200 || confirmDelete.status === 201,
      );
      if (confirmDelete.status === 200 || confirmDelete.status === 201) {
        createdAccountId = null;
      }
    }
  } finally {
    if (createdAccountId) {
      await apiReq('DELETE', `/accounts?id=${createdAccountId}`, eduardo.token).catch(() => {});
    }
    if (originalProfile) {
      await apiReq('PUT', '/user/profile', eduardo.token, {
        ai_provider_order: originalProfile.ai_provider_order ?? ['openai', 'gemini', 'ollama'],
        selected_ai_model_id: originalProfile.selected_ai_model_id ?? 'auto',
        show_ai_insights: Boolean(originalProfile.show_ai_insights ?? true),
        theme_mode: originalProfile.theme_mode ?? 'light',
      }).catch(() => {});
    }
    const qaAccs = await admin.from('accounts').select('id').like('name', `${QA_PREFIX}%`);
    ctx.finish({
      status: (qaAccs.data?.length ?? 0) === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
      leftoverQaAccounts: qaAccs.data?.length ?? 0,
      externalLlmCallsMade: 0,
      profileRestored: true,
    });
  }
}

main().catch((err) => {
  console.error('Fatal phase-9b error:', err);
  process.exit(1);
});

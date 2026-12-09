import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { createLiveContext, loadBackendEnv } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(
  __dirname,
  'milestone-13-2-live-verification-output.json',
);

const EXPECTED_PRESET_IDS = [
  'phone_first',
  'mac_first',
  'openai_first',
  'gemini_first',
];
const EXPECTED_DEFAULT_ORDER = ['openai', 'gemini', 'ollama', 'on_device'];

async function main() {
  const ctx = await createLiveContext('milestone-13-2', OUTPUT_JSON);
  const env = loadBackendEnv();
  const { pureAnon, eduardo, monica, record, apiReq } = ctx;
  let originalEduardo = null;
  let originalMonica = null;
  let restoredOk = false;

  try {
    // 1. Unauthenticated security checks -> 401
    for (const [method, endpoint] of [
      ['GET', '/user/profile'],
      ['PUT', '/user/profile'],
      ['GET', '/ai/models'],
    ]) {
      const res = await apiReq(
        method,
        endpoint,
        null,
        method === 'PUT' ? { ai_local_only: true } : undefined,
      );
      record(
        '13.2 Security',
        `Unauthenticated ${method} ${endpoint}`,
        '401 Unauthorized',
        `HTTP ${res.status}`,
        res.status === 401,
      );
    }

    // 2. GET /ai/models returns 4-tier default order & 4 presets
    const modelsRes = await apiReq('GET', '/ai/models', eduardo.token);
    const defaultOrder = modelsRes.json?.defaultProviderOrder ?? [];
    const presetIds = (modelsRes.json?.providerOrderPresets ?? []).map(
      (p) => p.id,
    );
    record(
      '13.2 Discovery',
      'GET /ai/models exposes 4-provider order & 4 presets (Phone First, Mac First, OpenAI First, Gemini First)',
      `200 + default=${JSON.stringify(EXPECTED_DEFAULT_ORDER)} + presets=${JSON.stringify(EXPECTED_PRESET_IDS)}`,
      `HTTP ${modelsRes.status} default=${JSON.stringify(defaultOrder)} presets=${JSON.stringify(presetIds)}`,
      modelsRes.status === 200 &&
        JSON.stringify(defaultOrder) === JSON.stringify(EXPECTED_DEFAULT_ORDER) &&
        JSON.stringify(presetIds) === JSON.stringify(EXPECTED_PRESET_IDS),
    );

    // Capture Eduardo & Monica baselines
    const eduBefore = await apiReq('GET', '/user/profile', eduardo.token);
    const monBefore = await apiReq('GET', '/user/profile', monica.token);
    originalEduardo = eduBefore.json;
    originalMonica = monBefore.json;

    // 3. Happy path: Phone First + Local Only + Per-Tier Models saved in Supabase public.profiles
    const phoneFirstPayload = {
      ai_provider_order: ['on_device', 'ollama', 'openai', 'gemini'],
      ai_local_only: true,
      ai_tier_models: {
        on_device: 'gemma-4-e4b',
        ollama: 'gemma4:12b',
        openai: 'gpt-5.4-pro',
        gemini: 'gemini-4-neon',
      },
    };
    const putPhoneFirst = await apiReq(
      'PUT',
      '/user/profile',
      eduardo.token,
      phoneFirstPayload,
    );
    const getPhoneFirst = await apiReq('GET', '/user/profile', eduardo.token);
    const persistedModels = getPhoneFirst.json?.ai_tier_models ?? {};
    const allFourModelsMatch =
      Object.keys(persistedModels).length === 4 &&
      persistedModels.on_device === 'gemma-4-e4b' &&
      persistedModels.ollama === 'gemma4:12b' &&
      persistedModels.openai === 'gpt-5.4-pro' &&
      persistedModels.gemini === 'gemini-4-neon';
    record(
      '13.2 Cloud Persistence',
      'PUT/GET /user/profile persists Phone First, ai_local_only=true & all 4 ai_tier_models in Supabase',
      '200/200 + exact 4-tier order, localOnly=true & 4 tier models',
      `HTTP ${putPhoneFirst.status}/${getPhoneFirst.status} order=${JSON.stringify(getPhoneFirst.json?.ai_provider_order)} localOnly=${getPhoneFirst.json?.ai_local_only} models=${JSON.stringify(persistedModels)}`,
      putPhoneFirst.status === 200 &&
        getPhoneFirst.status === 200 &&
        JSON.stringify(getPhoneFirst.json?.ai_provider_order) ===
          JSON.stringify(phoneFirstPayload.ai_provider_order) &&
        getPhoneFirst.json?.ai_local_only === true &&
        allFourModelsMatch,
    );

    // 4. Happy path: Mac First + Custom Model Name + Clearing a single tier back to default
    const macFirstPayload = {
      ai_provider_order: ['ollama', 'on_device', 'openai', 'gemini'],
      ai_local_only: false,
      ai_tier_models: {
        ollama: 'qwen3:8b-custom',
        openai: null,
      },
    };
    const putMacFirst = await apiReq(
      'PUT',
      '/user/profile',
      eduardo.token,
      macFirstPayload,
    );
    const getMacFirst = await apiReq('GET', '/user/profile', eduardo.token);
    record(
      '13.2 Custom Tier Models',
      'PUT/GET /user/profile saves Mac First, custom model override & clears omitted/null tiers',
      '200/200 + order=[ollama,on_device,openai,gemini] + models={ollama:"qwen3:8b-custom"}',
      `HTTP ${putMacFirst.status}/${getMacFirst.status} order=${JSON.stringify(getMacFirst.json?.ai_provider_order)} models=${JSON.stringify(getMacFirst.json?.ai_tier_models)}`,
      putMacFirst.status === 200 &&
        getMacFirst.status === 200 &&
        JSON.stringify(getMacFirst.json?.ai_provider_order) ===
          JSON.stringify(macFirstPayload.ai_provider_order) &&
        getMacFirst.json?.ai_local_only === false &&
        JSON.stringify(getMacFirst.json?.ai_tier_models) ===
          JSON.stringify({ ollama: 'qwen3:8b-custom' }),
    );

    // 5. Negative DTO validation checks -> 400 Bad Request
    const negativeCases = [
      {
        name: 'Rejects unknown AI provider ("anthropic")',
        body: { ai_provider_order: ['anthropic', 'openai'] },
      },
      {
        name: 'Rejects unknown tier key in ai_tier_models',
        body: { ai_tier_models: { unknown_tier: 'my-model' } },
      },
      {
        name: 'Rejects oversized custom model name (>120 chars)',
        body: { ai_tier_models: { openai: 'x'.repeat(121) } },
      },
      {
        name: 'Rejects non-boolean ai_local_only',
        body: { ai_local_only: 'yes' },
      },
    ];
    for (const tc of negativeCases) {
      const res = await apiReq('PUT', '/user/profile', eduardo.token, tc.body);
      record(
        '13.2 Negative Validation',
        tc.name,
        '400 Bad Request',
        `HTTP ${res.status}`,
        res.status === 400,
      );
    }

    // 6. Cross-Partner RLS Isolation (Monica's Pixel 9a profile untouched & Monica cannot mutate Eduardo's row)
    const monAfter = await apiReq('GET', '/user/profile', monica.token);
    const monicaUntouched =
      monAfter.status === 200 &&
      JSON.stringify(monAfter.json?.ai_provider_order) ===
        JSON.stringify(originalMonica?.ai_provider_order) &&
      Boolean(monAfter.json?.ai_local_only) ===
        Boolean(originalMonica?.ai_local_only) &&
      JSON.stringify(monAfter.json?.ai_tier_models ?? {}) ===
        JSON.stringify(originalMonica?.ai_tier_models ?? {});
    record(
      '13.2 Partner Independence',
      "Eduardo's AI settings changes never alter Monica's profile",
      'Monica profile identical before & after',
      `HTTP ${monAfter.status} monicaOrder=${JSON.stringify(monAfter.json?.ai_provider_order)}`,
      monicaUntouched,
    );

    // Direct Supabase RLS test: Monica attempts to update Eduardo's profiles row
    const monicaClient = createClient(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      {
        global: { headers: { Authorization: `Bearer ${monica.token}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      },
    );
    const crossUpdate = await monicaClient
      .from('profiles')
      .update({ ai_local_only: true })
      .eq('id', eduardo.userId)
      .select('id, ai_local_only');
    const eduAfterAttack = await apiReq('GET', '/user/profile', eduardo.token);
    record(
      '13.2 Anti-BOLA RLS',
      "Monica cannot mutate Eduardo's public.profiles AI preferences via PostgREST",
      '0 rows mutated & Eduardo ai_local_only remains false',
      `rows=${(crossUpdate.data ?? []).length}, eduardoLocalOnly=${eduAfterAttack.json?.ai_local_only}`,
      (crossUpdate.data ?? []).length === 0 &&
        eduAfterAttack.json?.ai_local_only === false,
    );

    // Direct Supabase RLS test: anon receives 0 profile rows
    const anonSelect = await pureAnon
      .from('profiles')
      .select('id, ai_provider_order, ai_local_only, ai_tier_models');
    record(
      '13.2 Anon RLS',
      'Unauthenticated anon PostgREST read on public.profiles returns 0 rows',
      '0 rows',
      `rows=${(anonSelect.data ?? []).length}`,
      (anonSelect.data ?? []).length === 0,
    );
  } finally {
    if (originalEduardo) {
      const restoreRes = await apiReq('PUT', '/user/profile', eduardo.token, {
        ai_provider_order:
          originalEduardo.ai_provider_order ?? EXPECTED_DEFAULT_ORDER,
        ai_local_only: Boolean(originalEduardo.ai_local_only ?? false),
        ai_tier_models: originalEduardo.ai_tier_models ?? {},
        selected_ai_model_id: originalEduardo.selected_ai_model_id ?? 'auto',
        show_ai_insights: Boolean(originalEduardo.show_ai_insights ?? false),
        theme_mode: originalEduardo.theme_mode ?? 'light',
      });
      const verifyRestore = await apiReq('GET', '/user/profile', eduardo.token);
      restoredOk =
        restoreRes.status === 200 &&
        verifyRestore.status === 200 &&
        Boolean(verifyRestore.json?.ai_local_only) ===
          Boolean(originalEduardo.ai_local_only ?? false) &&
        JSON.stringify(verifyRestore.json?.ai_tier_models ?? {}) ===
          JSON.stringify(originalEduardo.ai_tier_models ?? {});
    }
  }

  ctx.finish({
    status: restoredOk ? 'CLEANED' : 'FAILED_RESTORE',
    eduardoProfileRestored: restoredOk,
    leftoverQaRows: 0,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

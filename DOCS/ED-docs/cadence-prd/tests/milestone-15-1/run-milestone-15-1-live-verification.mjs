#!/usr/bin/env node
/**
 * Milestone 15.1 — Repeatable Live Backend Verification Script
 * Verifies:
 *   1. GET /health -> 200 OK
 *   2. Negative 401 unauthenticated checks on GET /ai/models and POST /ai/chat
 *   3. GET /ai/models -> providers.ollama.defaultModel === "gemma4:latest",
 *      ollama-gemma4-latest isDefault & available, reachable === true
 *   4. Live POST /ai/chat (provider: "ollama", default model) -> succeeds with gemma4:latest
 *   5. Negative 503 missing-model check for an uninstalled Ollama model tag
 *   6. Zero leftover QA user/profile data verified post-teardown
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../../../..');
const OUTPUT_PATH = path.join(
  __dirname,
  'milestone-15-1-live-verification-output.json',
);

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    out[key] = val;
  }
  return out;
}

const env = { ...loadEnv(path.join(BACKEND_ROOT, '.env')), ...process.env };
const BASE_URL = env.VERIFY_BASE_URL || 'http://127.0.0.1:3979';
const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = env.SUPABASE_SECRET_KEY || env.SUPABASE_KEY;
const SUPABASE_PUBLISHABLE_KEY =
  env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env');
}

const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const anon = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function httpJson(endpoint, options = {}) {
  const res = await fetch(`${BASE_URL}${endpoint}`, options);
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  return { status: res.status, body };
}

async function main() {
  const results = {
    milestone: '15.1',
    executedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    checks: {},
    teardown: {},
  };

  let qaUserId = null;
  const qaEmail = `qa.m151.${Date.now()}@example.com`;
  const qaPassword = `QaPass!${Date.now()}Aa1`;

  try {
    // 1. Health check
    const health = await httpJson('/health');
    assert(health.status === 200, `Expected /health 200, got ${health.status}`);
    results.checks.health = { status: health.status, ok: true };

    // 2. Negative 401 unauthenticated checks
    const unauthModels = await httpJson('/ai/models');
    assert(
      unauthModels.status === 401,
      `Expected /ai/models 401 without JWT, got ${unauthModels.status}`,
    );
    const unauthChat = await httpJson('/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hello', history: [] }),
    });
    assert(
      unauthChat.status === 401,
      `Expected /ai/chat 401 without JWT, got ${unauthChat.status}`,
    );
    results.checks.unauthenticatedBlocked = {
      modelsStatus: unauthModels.status,
      chatStatus: unauthChat.status,
      ok: true,
    };

    // 3. Provision isolated temporary QA user
    const created = await admin.auth.admin.createUser({
      email: qaEmail,
      password: qaPassword,
      email_confirm: true,
    });
    assert(!created.error && created.data?.user?.id, 'Failed to create QA user');
    qaUserId = created.data.user.id;

    const { error: profileErr } = await admin
      .from('profiles')
      .update({ role: 'super_admin' })
      .eq('id', qaUserId);
    assert(!profileErr, `Failed to elevate QA profile role: ${profileErr?.message}`);

    const signIn = await anon.auth.signInWithPassword({
      email: qaEmail,
      password: qaPassword,
    });
    assert(!signIn.error && signIn.data?.session?.access_token, 'QA signIn failed');
    const token = signIn.data.session.access_token;
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    // 4. GET /ai/models verifies gemma4:latest default + live discovery
    const modelsRes = await httpJson('/ai/models', { headers: authHeaders });
    assert(modelsRes.status === 200, `Expected /ai/models 200, got ${modelsRes.status}`);
    const ollamaMeta = modelsRes.body?.providers?.ollama;
    assert(
      ollamaMeta?.defaultModel === 'gemma4:latest',
      `Expected ollama.defaultModel === "gemma4:latest", got ${ollamaMeta?.defaultModel}`,
    );
    assert(
      ollamaMeta?.reachable === true,
      `Expected local Mac Ollama reachable === true`,
    );
    const defaultOllamaOption = (modelsRes.body?.models || []).find(
      (m) => m.id === 'ollama-gemma4-latest',
    );
    assert(
      defaultOllamaOption &&
        defaultOllamaOption.model === 'gemma4:latest' &&
        defaultOllamaOption.isDefault === true &&
        defaultOllamaOption.available === true,
      `Expected ollama-gemma4-latest to be default and available`,
    );
    const ollamaOptions = (modelsRes.body?.models || []).filter(
      (m) => m.provider === 'ollama',
    );
    assert(
      ollamaOptions[0]?.model === 'gemma4:latest',
      `Expected gemma4:latest first among Ollama options, got ${ollamaOptions[0]?.model}`,
    );
    results.checks.aiModelsDiscovery = {
      status: modelsRes.status,
      ollamaDefaultModel: ollamaMeta.defaultModel,
      ollamaReachable: ollamaMeta.reachable,
      installedModelsCount: ollamaMeta.installedModels.length,
      installedModels: ollamaMeta.installedModels,
      firstOllamaOption: ollamaOptions[0]?.id,
      ok: true,
    };

    // 5. Live POST /ai/chat using local Mac Ollama default (gemma4:latest)
    const chatStartMs = Date.now();
    const chatRes = await httpJson('/ai/chat', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        message: 'Reply in one short sentence greeting me in GBP.',
        history: [],
        provider: 'ollama',
      }),
    });
    const chatDurationMs = Date.now() - chatStartMs;
    assert(
      chatRes.status === 200 || chatRes.status === 201,
      `Expected /ai/chat 200/201, got ${chatRes.status}: ${JSON.stringify(chatRes.body)}`,
    );
    assert(
      chatRes.body?.providerUsed === 'ollama',
      `Expected providerUsed === "ollama", got ${chatRes.body?.providerUsed}`,
    );
    assert(
      chatRes.body?.modelUsed === 'gemma4:latest',
      `Expected modelUsed === "gemma4:latest", got ${chatRes.body?.modelUsed}`,
    );
    assert(
      typeof chatRes.body?.reply === 'string' && chatRes.body.reply.trim().length > 0,
      `Expected non-empty reply from gemma4:latest`,
    );
    results.checks.liveOllamaDefaultChat = {
      status: chatRes.status,
      providerUsed: chatRes.body.providerUsed,
      modelUsed: chatRes.body.modelUsed,
      durationMs: chatDurationMs,
      replyPreview: chatRes.body.reply.slice(0, 140),
      ok: true,
    };

    // 6. Negative 503 missing-model check
    const missingModelRes = await httpJson('/ai/chat', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        message: 'Hello',
        history: [],
        provider: 'ollama',
        model: 'nonexistent-model:99b',
      }),
    });
    assert(
      missingModelRes.status === 503,
      `Expected 503 for uninstalled model, got ${missingModelRes.status}`,
    );
    assert(
      String(missingModelRes.body?.message || '').includes('nonexistent-model:99b'),
      `Expected honest missing-model error message`,
    );
    results.checks.uninstalledModelRejected503 = {
      status: missingModelRes.status,
      message: missingModelRes.body?.message,
      ok: true,
    };
  } finally {
    if (qaUserId) {
      await admin.from('alert_preferences').delete().eq('user_id', qaUserId);
      await admin.from('account_types').delete().eq('user_id', qaUserId);
      await admin.from('expense_natures').delete().eq('user_id', qaUserId);
      await admin.from('profiles').delete().eq('id', qaUserId);
      await admin.auth.admin.deleteUser(qaUserId);

      const { data: remainingProfiles } = await admin
        .from('profiles')
        .select('id')
        .eq('id', qaUserId);
      results.teardown = {
        qaUserDeleted: true,
        qaProfilesLeft: remainingProfiles?.length ?? -1,
      };
      assert(
        (remainingProfiles?.length ?? -1) === 0,
        'QA profile still exists after teardown!',
      );
    }
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(results, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

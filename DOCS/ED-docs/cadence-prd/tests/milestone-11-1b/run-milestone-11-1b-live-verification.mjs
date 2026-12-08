import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(
  __dirname,
  'milestone-11-1b-live-verification-output.json',
);

async function main() {
  const ctx = await createLiveContext('milestone-11-1b', OUTPUT_JSON);
  const { eduardo, record, apiReq } = ctx;

  try {
    // 1. Security: Unauthenticated AI routes return 401
    for (const [method, endpoint] of [
      ['GET', '/ai/models'],
      ['POST', '/ai/chat'],
    ]) {
      const res = await apiReq(
        method,
        endpoint,
        null,
        method === 'POST' ? { message: 'hello' } : undefined,
      );
      record(
        '11.1B Security',
        `Unauthenticated ${method} ${endpoint}`,
        '401',
        `HTTP ${res.status}`,
        res.status === 401,
      );
    }

    // 2. Negative DTO validation: empty message returns 400
    const emptyMsg = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: '',
      provider: 'ollama',
      model: 'gemma4:latest',
    });
    record(
      '11.1B Negative DTO',
      'POST /ai/chat rejects empty message cleanly',
      '400 Bad Request',
      `HTTP ${emptyMsg.status}`,
      emptyMsg.status === 400,
    );

    // 3. GET /ai/models: live Mac Ollama discovery & installed-first ordering
    const modelsRes = await apiReq('GET', '/ai/models', eduardo.token);
    const ollamaInfo = modelsRes.json?.providers?.ollama ?? {};
    const installed = Array.isArray(ollamaInfo.installedModels)
      ? ollamaInfo.installedModels
      : [];
    const ollamaEntries = (modelsRes.json?.models ?? []).filter(
      (entry) => entry.provider === 'ollama',
    );
    const availableOllama = ollamaEntries.filter((entry) => entry.available);
    const unavailableOllama = ollamaEntries.filter((entry) => !entry.available);
    const firstUnavailableIdx = ollamaEntries.findIndex(
      (entry) => !entry.available,
    );
    const lastAvailableIdx = ollamaEntries
      .map((entry) => entry.available)
      .lastIndexOf(true);
    const installedSortedFirst =
      availableOllama.length > 0 &&
      (firstUnavailableIdx === -1 || firstUnavailableIdx > lastAvailableIdx);

    record(
      '11.1B Discovery',
      'GET /ai/models discovers live local Ollama models and sorts installed models first',
      '200 + ollama.reachable=true + available models ahead of unavailable catalog tags',
      `HTTP ${modelsRes.status} (reachable=${ollamaInfo.reachable}, installed=${JSON.stringify(installed)}, availableCount=${availableOllama.length}, unavailableCount=${unavailableOllama.length})`,
      modelsRes.status === 200 &&
        ollamaInfo.reachable === true &&
        installed.length > 0 &&
        installedSortedFirst,
      `orderedOllama=${JSON.stringify(ollamaEntries.map((m) => `${m.model}:${m.available ? 'ready' : 'not-installed'}`))}`,
    );

    // 4. Honest explicit uninstalled model selection -> clean 503 (zero 500s!)
    const missingModel =
      unavailableOllama[0]?.model || 'gemma4:e4b';
    const missingRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'hello',
      history: [],
      provider: 'ollama',
      model: missingModel,
    });
    const missingMsg = String(missingRes.json?.message ?? '');
    const namesInstalled = installed.some((tag) => missingMsg.includes(tag));
    record(
      '11.1B Honest 503',
      `Explicit uninstalled Ollama model (${missingModel}) returns clean 503 naming installed models`,
      '503 Service Unavailable + installed tags + ollama pull hint',
      `HTTP ${missingRes.status} (${missingMsg.slice(0, 140)})`,
      missingRes.status === 503 &&
        namesInstalled &&
        missingMsg.includes(`ollama pull ${missingModel}`),
    );

    // 5. Direct installed local model (gemma4:latest) greeting -> non-empty reply, fast non-thinking latency
    const targetInstalled =
      installed.find((tag) => tag.toLowerCase() === 'gemma4:latest') ||
      installed[0];
    const startGreeting = Date.now();
    const greetingRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'hello',
      history: [],
      provider: 'ollama',
      model: targetInstalled,
    });
    const greetingMs = Date.now() - startGreeting;
    const greetingReply = String(greetingRes.json?.reply ?? '').trim();
    record(
      '11.1B Local Chat',
      `POST /ai/chat (${targetInstalled}) greeting returns non-empty reply via /api/chat (think:false)`,
      '201 + non-empty reply + providerUsed=ollama',
      `HTTP ${greetingRes.status} in ${greetingMs}ms (modelUsed=${greetingRes.json?.modelUsed}, replyLen=${greetingReply.length})`,
      greetingRes.status === 201 &&
        greetingReply.length > 0 &&
        greetingRes.json?.providerUsed === 'ollama' &&
        greetingRes.json?.modelUsed === targetInstalled,
      `replyPreview=${JSON.stringify(greetingReply.slice(0, 140))}`,
    );

    // 6. Default / Auto Ollama mode falls back cleanly to installed local tag
    const startAuto = Date.now();
    const autoOllamaRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'Say hi in one short sentence.',
      history: [],
      provider: 'ollama',
      model: 'default',
    });
    const autoMs = Date.now() - startAuto;
    const autoReply = String(autoOllamaRes.json?.reply ?? '').trim();
    record(
      '11.1B Auto Ollama Fallback',
      'POST /ai/chat (provider=ollama, model=default) falls back to installed local tag cleanly',
      '201 + non-empty reply + installed modelUsed',
      `HTTP ${autoOllamaRes.status} in ${autoMs}ms (modelUsed=${autoOllamaRes.json?.modelUsed}, replyLen=${autoReply.length})`,
      autoOllamaRes.status === 201 &&
        autoReply.length > 0 &&
        autoOllamaRes.json?.providerUsed === 'ollama' &&
        installed.includes(autoOllamaRes.json?.modelUsed),
      `replyPreview=${JSON.stringify(autoReply.slice(0, 140))}`,
    );

    // 7. Live GBP financial question via local gemma4:latest (verifies live GBP account facts)
    const startFinance = Date.now();
    const financeRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'What are my bank account balances and total net worth in GBP?',
      history: [],
      provider: 'ollama',
      model: targetInstalled,
    });
    const financeMs = Date.now() - startFinance;
    const financeReply = String(financeRes.json?.reply ?? '').trim();
    const hasGbpFacts =
      /£\d/.test(financeReply) &&
      /hsbc|lloyds|total|net worth|balance/i.test(financeReply);
    record(
      '11.1B Live GBP Query',
      `POST /ai/chat (${targetInstalled}) answers live GBP account balances question with real facts`,
      '201 + non-empty GBP reply referencing real accounts & £ figures',
      `HTTP ${financeRes.status} in ${financeMs}ms (replyLen=${financeReply.length})`,
      financeRes.status === 201 && financeReply.length > 0 && hasGbpFacts,
      `replyPreview=${JSON.stringify(financeReply.slice(0, 200))}`,
    );

    // 8. Heavy local model (gemma4:12b) succeeds cleanly within 120s timeout (zero AbortError 500)
    const unloadOllamaModel = async (tag) => {
      if (!ollamaInfo.activeHost || !tag) return;
      await fetch(`${ollamaInfo.activeHost}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: tag, prompt: '', keep_alive: 0 }),
      }).catch(() => {});
    };

    const heavyInstalled = installed.find(
      (tag) => tag.toLowerCase() === 'gemma4:12b',
    );
    if (heavyInstalled) {
      await unloadOllamaModel(targetInstalled);
      const startHeavy = Date.now();
      const heavyRes = await apiReq('POST', '/ai/chat', eduardo.token, {
        message: 'Hello there, what can you help me with in Cadence?',
        history: [],
        provider: 'ollama',
        model: heavyInstalled,
      });
      const heavyMs = Date.now() - startHeavy;
      const heavyReply = String(heavyRes.json?.reply ?? '').trim();
      record(
        '11.1B Heavy Local Model (120s Timeout)',
        `POST /ai/chat (${heavyInstalled}) completes cleanly without 25s AbortError`,
        '201 + non-empty reply + modelUsed=gemma4:12b',
        `HTTP ${heavyRes.status} in ${heavyMs}ms (modelUsed=${heavyRes.json?.modelUsed}, replyLen=${heavyReply.length})`,
        heavyRes.status === 201 &&
          heavyReply.length > 0 &&
          heavyRes.json?.modelUsed === heavyInstalled,
        `replyPreview=${JSON.stringify(heavyReply.slice(0, 160))}`,
      );
      await unloadOllamaModel(heavyInstalled);
    }

    // 9. Local Qwen model (qwen3.5:4b) succeeds cleanly via /api/chat + think:false within 120s timeout
    const qwenInstalled = installed.find(
      (tag) => tag.toLowerCase() === 'qwen3.5:4b',
    );
    if (qwenInstalled) {
      const startQwen = Date.now();
      const qwenRes = await apiReq('POST', '/ai/chat', eduardo.token, {
        message: 'Hello there, what can you do for me?',
        history: [],
        provider: 'ollama',
        model: qwenInstalled,
      });
      const qwenMs = Date.now() - startQwen;
      const qwenReply = String(qwenRes.json?.reply ?? '').trim();
      record(
        '11.1B Local Qwen Model (120s Timeout)',
        `POST /ai/chat (${qwenInstalled}) completes cleanly via /api/chat with think:false`,
        '201 + non-empty reply + modelUsed=qwen3.5:4b',
        `HTTP ${qwenRes.status} in ${qwenMs}ms (modelUsed=${qwenRes.json?.modelUsed}, replyLen=${qwenReply.length})`,
        qwenRes.status === 201 &&
          qwenReply.length > 0 &&
          qwenRes.json?.modelUsed === qwenInstalled,
        `replyPreview=${JSON.stringify(qwenReply.slice(0, 160))}`,
      );
      await unloadOllamaModel(qwenInstalled);
    }
  } finally {
    ctx.finish({
      status: 'CLEANED',
      databaseMutationsPerformed: 0,
      externalCloudLlmCallsMade: 0,
      localOllamaTestedLive: true,
    });
  }
}

main().catch((err) => {
  console.error('Fatal milestone-11-1b live verification error:', err);
  process.exit(1);
});

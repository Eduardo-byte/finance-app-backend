import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(
  __dirname,
  'milestone-13-3-live-verification-output.json',
);

const QA_PRIVATE_NOTE = `QA-13.3-PRIVATE-RLS-${Date.now()}`;
const QA_DRAFT_NOTE = `QA-13.3-DRAFT-NO-WRITE-${Date.now()}`;

async function main() {
  const ctx = await createLiveContext('milestone-13-3', OUTPUT_JSON);
  const { eduardo, monica, record, apiReq } = ctx;
  let qaTxId = null;
  let leftoverQaCount = -1;
  let originalLocalOnly = false;
  let toggledLocalOnly = false;

  try {
    // 1. Unauthenticated security checks -> 401
    for (const [endpoint, body] of [
      ['/ai/local/context', { includeDashboardSummary: true }],
      ['/ai/local/interpret', { rawResponse: '{"reply":"hi"}' }],
    ]) {
      const res = await apiReq('POST', endpoint, null, body);
      record(
        '13.3 Security',
        `Unauthenticated POST ${endpoint}`,
        '401 Unauthorized',
        `HTTP ${res.status}`,
        res.status === 401,
      );
    }

    // 2. Negative DTO validation checks -> 400 Bad Request
    const negativeCases = [
      {
        name: 'Rejects empty rawResponse on POST /ai/local/interpret',
        endpoint: '/ai/local/interpret',
        body: { rawResponse: '' },
      },
      {
        name: 'Rejects non-boolean includeDashboardSummary on POST /ai/local/context',
        endpoint: '/ai/local/context',
        body: { includeDashboardSummary: 'yes' },
      },
      {
        name: 'Rejects non-boolean strictProviderOrder on POST /ai/chat',
        endpoint: '/ai/chat',
        body: { message: 'Hello', strictProviderOrder: 'yes' },
      },
    ];
    for (const tc of negativeCases) {
      const res = await apiReq('POST', tc.endpoint, eduardo.token, tc.body);
      record(
        '13.3 Negative Validation',
        tc.name,
        '400 Bad Request',
        `HTTP ${res.status}`,
        res.status === 400,
      );
    }

    // 3. Happy path: POST /ai/local/context (0 cloud LLM spend, preloads core + Safe to Spend + ignores mutation tool)
    const contextRes = await apiReq('POST', '/ai/local/context', eduardo.token, {
      includeDashboardSummary: true,
      requestedTools: [
        { type: 'get_debts', parameters: { view: 'personal' } },
        // Security check: mutation tool MUST be ignored inside /ai/local/context
        { type: 'delete_account', parameters: { id: '00000000-0000-0000-0000-000000000000' } },
      ],
    });
    const ctxPrompt = String(contextRes.json?.systemPrompt ?? '');
    const loadedTools = Array.isArray(contextRes.json?.loadedTools)
      ? contextRes.json.loadedTools
      : [];
    record(
      '13.3 Local Context',
      'POST /ai/local/context returns RLS-safe systemPrompt + dashboard & debts with 0 cloud LLM spend and ignores mutation tools',
      '201 + loadedTools includes get_dashboard_summary & get_debts + UUID-complete prompt',
      `HTTP ${contextRes.status} loadedTools=${JSON.stringify(loadedTools)} promptLen=${ctxPrompt.length}`,
      (contextRes.status === 200 || contextRes.status === 201) &&
        loadedTools.includes('get_dashboard_summary') &&
        loadedTools.includes('get_debts') &&
        !loadedTools.includes('delete_account') &&
        ctxPrompt.includes('CONFIRMED FINANCIAL FACTS') &&
        ctxPrompt.includes('UUID'),
    );

    // 4. Happy path: POST /ai/local/interpret direct reply + key-drift tolerance + ghost-confirm strip
    const directRes = await apiReq('POST', '/ai/local/interpret', eduardo.token, {
      rawResponse: JSON.stringify({
        response:
          'Your Safe to Spend is ready. Please review the details below and tap Confirm to proceed.',
      }),
      providerUsed: 'on_device',
      modelUsed: 'Gemini Nano 4 Full [TPU]',
    });
    const directReply = String(directRes.json?.response?.reply ?? '');
    record(
      '13.3 Local Interpret',
      'POST /ai/local/interpret normalizes local-model key drift and strips ghost-confirm text',
      'status=final + providerUsed=on_device + modelUsed=Gemini Nano 4 Full [TPU] + no tap Confirm',
      `HTTP ${directRes.status} status=${directRes.json?.status} model=${directRes.json?.response?.modelUsed} reply=${JSON.stringify(directReply)}`,
      (directRes.status === 200 || directRes.status === 201) &&
        directRes.json?.status === 'final' &&
        directRes.json?.response?.providerUsed === 'on_device' &&
        directRes.json?.response?.modelUsed === 'Gemini Nano 4 Full [TPU]' &&
        directReply.includes('Safe to Spend') &&
        !directReply.toLowerCase().includes('tap confirm'),
    );

    // 5. Happy path: POST /ai/local/interpret read-tool follow-up loop
    const followupRes = await apiReq('POST', '/ai/local/interpret', eduardo.token, {
      rawResponse: JSON.stringify({
        reply: 'Let me check your debts.',
        actions: [{ type: 'get_debts', parameters: { view: 'personal' } }],
      }),
      providerUsed: 'on_device',
      modelUsed: 'Gemma 4 E4B (Phone)',
    });
    const executedTypes = (followupRes.json?.executedTools ?? []).map(
      (item) => item.type,
    );
    record(
      '13.3 Read-Tool Loop',
      'POST /ai/local/interpret executes requested read tools and returns needs_tool_followup',
      'status=needs_tool_followup + executedTools=[get_debts] + refreshed systemPrompt',
      `HTTP ${followupRes.status} status=${followupRes.json?.status} executed=${JSON.stringify(executedTypes)}`,
      (followupRes.status === 200 || followupRes.status === 201) &&
        followupRes.json?.status === 'needs_tool_followup' &&
        executedTypes.includes('get_debts') &&
        typeof followupRes.json?.systemPrompt === 'string' &&
        followupRes.json.systemPrompt.length > 200,
    );

    // 6. Happy path + Rule F17: POST /ai/local/interpret intercepts mutations into Draft Card with 0 silent DB writes
    const accountsRes = await apiReq('GET', '/accounts', eduardo.token);
    const firstAccount = Array.isArray(accountsRes.json)
      ? accountsRes.json[0]
      : null;
    const draftRes = await apiReq('POST', '/ai/local/interpret', eduardo.token, {
      rawResponse: JSON.stringify({
        reply: 'Prepared your £18.75 groceries expense draft.',
        actions: [
          {
            type: 'create_transaction',
            parameters: {
              amount: 18.75,
              type: 'expense',
              account_name: firstAccount?.name ?? 'HSBC',
              category_name: 'Groceries',
              note: QA_DRAFT_NOTE,
            },
          },
        ],
      }),
      providerUsed: 'on_device',
      modelUsed: 'Gemma 4 E4B (Phone)',
    });
    const txAfterDraft = await apiReq('GET', '/transactions?limit=30', eduardo.token);
    const silentWrites = (Array.isArray(txAfterDraft.json) ? txAfterDraft.json : []).filter(
      (tx) => String(tx.note ?? '').includes(QA_DRAFT_NOTE),
    );
    const returnedDraft = draftRes.json?.response?.draft;
    record(
      '13.3 Draft Parity (Rule F17)',
      'POST /ai/local/interpret intercepts create_transaction into editable AiActionDraft with 0 silent writes',
      'status=final + draft.actionType=create_transaction + needsConfirmation=true + 0 DB writes',
      `HTTP ${draftRes.status} actionType=${returnedDraft?.actionType} needsConfirm=${returnedDraft?.needsConfirmation} silentWrites=${silentWrites.length}`,
      (draftRes.status === 200 || draftRes.status === 201) &&
        draftRes.json?.status === 'final' &&
        returnedDraft?.actionType === 'create_transaction' &&
        returnedDraft?.needsConfirmation === true &&
        silentWrites.length === 0,
    );

    // 7. Strict Segment Routing check: POST /ai/chat with strictProviderOrder=true & ["on_device"] never calls paid cloud
    const strictEmptyServerRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'Quick routing guard check',
      history: [],
      provider: 'auto',
      model: 'default',
      providerOrder: ['on_device'],
      strictProviderOrder: true,
    });
    record(
      '13.3 Strict Segment Routing',
      'POST /ai/chat with strictProviderOrder=true and providerOrder=["on_device"] returns clean 503 without calling paid cloud',
      '503 Service Unavailable with zero providerUsed',
      `HTTP ${strictEmptyServerRes.status} msg=${JSON.stringify(strictEmptyServerRes.json?.message ?? '')}`,
      strictEmptyServerRes.status === 503 &&
        !strictEmptyServerRes.json?.providerUsed,
    );

    // 7b. Live Local Only guard returns clean HTTP 503 with plain-English message (zero paid cloud call)
    const profileBefore = await apiReq('GET', '/user/profile', eduardo.token);
    originalLocalOnly = Boolean(profileBefore.json?.ai_local_only ?? false);
    await apiReq('PUT', '/user/profile', eduardo.token, { ai_local_only: true });
    toggledLocalOnly = true;
    const localOnlyBlockRes = await apiReq('POST', '/ai/chat', eduardo.token, {
      message: 'Should be blocked by Local Only',
      history: [],
      provider: 'openai',
      model: 'gpt-5.4-mini',
    });
    const localOnlyMsg = String(localOnlyBlockRes.json?.message ?? '');
    record(
      '13.3 Local Only Guard',
      'POST /ai/chat with ai_local_only=true blocks direct paid OpenAI request with clean 503 plain-English error',
      '503 + "Local Only mode is enabled..."',
      `HTTP ${localOnlyBlockRes.status} msg=${JSON.stringify(localOnlyMsg)}`,
      localOnlyBlockRes.status === 503 &&
        localOnlyMsg.includes('Local Only mode is enabled'),
    );
    await apiReq('PUT', '/user/profile', eduardo.token, {
      ai_local_only: originalLocalOnly,
    });
    toggledLocalOnly = false;

    // 8. Cross-Partner RLS Isolation on POST /ai/local/context (Eduardo's private transaction invisible to Monica)
    if (firstAccount?.id) {
      const createPrivate = await apiReq('POST', '/transactions', eduardo.token, {
        amount: 1.11,
        type: 'expense',
        account_id: firstAccount.id,
        note: QA_PRIVATE_NOTE,
        date: new Date().toISOString().slice(0, 10),
        scope: 'private',
      });
      qaTxId = createPrivate.json?.id ?? null;

      const eduPrivateCtx = await apiReq('POST', '/ai/local/context', eduardo.token, {
        includeDashboardSummary: false,
        requestedTools: [{ type: 'get_transactions', parameters: { limit: 25 } }],
      });
      const monPrivateCtx = await apiReq('POST', '/ai/local/context', monica.token, {
        includeDashboardSummary: false,
        requestedTools: [{ type: 'get_transactions', parameters: { limit: 25 } }],
      });

      const eduSeesPrivate = String(eduPrivateCtx.json?.systemPrompt ?? '').includes(
        QA_PRIVATE_NOTE,
      );
      const monSeesPrivate = String(monPrivateCtx.json?.systemPrompt ?? '').includes(
        QA_PRIVATE_NOTE,
      );
      record(
        '13.3 Cross-Partner RLS',
        "Eduardo's scope='private' transaction appears in Eduardo's /ai/local/context and NEVER in Monica's",
        'eduSeesPrivate=true & monSeesPrivate=false',
        `qaTxId=${qaTxId ? 'created' : 'none'} eduSees=${eduSeesPrivate} monSees=${monSeesPrivate}`,
        Boolean(qaTxId) && eduSeesPrivate && !monSeesPrivate,
      );
    }
  } finally {
    if (toggledLocalOnly) {
      await apiReq('PUT', '/user/profile', eduardo.token, {
        ai_local_only: originalLocalOnly,
      });
    }
    if (qaTxId) {
      await apiReq('DELETE', `/transactions?id=${qaTxId}`, eduardo.token);
    }
    const existingQa = await apiReq('GET', '/transactions?limit=100', eduardo.token);
    const staleQaRows = (Array.isArray(existingQa.json) ? existingQa.json : []).filter(
      (tx) => String(tx.note ?? '').includes('QA-13.3-'),
    );
    for (const row of staleQaRows) {
      if (row?.id) {
        await apiReq('DELETE', `/transactions?id=${row.id}`, eduardo.token);
      }
    }
    const verifyTx = await apiReq('GET', '/transactions?limit=100', eduardo.token);
    const leftover = (Array.isArray(verifyTx.json) ? verifyTx.json : []).filter(
      (tx) => String(tx.note ?? '').includes('QA-13.3-'),
    );
    leftoverQaCount = leftover.length;
  }

  ctx.finish({
    status: leftoverQaCount === 0 ? 'CLEANED' : 'LEFTOVER_DETECTED',
    deletedPrivateQaTxId: qaTxId,
    leftoverQaRows: leftoverQaCount,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

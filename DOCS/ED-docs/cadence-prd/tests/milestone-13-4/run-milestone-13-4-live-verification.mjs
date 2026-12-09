import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveContext } from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(
  __dirname,
  'milestone-13-4-live-verification-output.json',
);
const SAMPLE_RECEIPT_PNG = path.join(__dirname, 'sample-uk-receipt.png');

async function main() {
  const ctx = await createLiveContext('milestone-13-4', OUTPUT_JSON);
  const { eduardo, monica, record, apiReq } = ctx;
  let originalLocalOnly = false;
  let toggledLocalOnly = false;

  try {
    // 1. Unauthenticated security guard -> 401
    const unauthRes = await apiReq('POST', '/ai/receipt/scan', null, {
      rawExtractionJson: '{"merchant":"Tesco","amount":5.55}',
    });
    record(
      '13.4 Security',
      'Unauthenticated POST /ai/receipt/scan',
      '401 Unauthorized',
      `HTTP ${unauthRes.status}`,
      unauthRes.status === 401,
    );

    // 2. Negative DTO validation checks -> 400 Bad Request
    const emptyBodyRes = await apiReq('POST', '/ai/receipt/scan', eduardo.token, {});
    record(
      '13.4 Negative Validation',
      'Rejects empty body (neither imageBase64 nor rawExtractionJson)',
      '400 Bad Request',
      `HTTP ${emptyBodyRes.status}`,
      emptyBodyRes.status === 400,
    );

    const badMimeRes = await apiReq('POST', '/ai/receipt/scan', eduardo.token, {
      imageBase64: 'ZmFrZQ==',
      mimeType: 'application/pdf',
    });
    record(
      '13.4 Negative Validation',
      'Rejects unsupported mimeType (application/pdf)',
      '400 Bad Request',
      `HTTP ${badMimeRes.status}`,
      badMimeRes.status === 400,
    );

    // 3. Happy path (Tier 1 zero-upload on-device JSON -> UUID-resolved TransactionDraft with 0 silent DB writes)
    const txBeforeRes = await apiReq('GET', '/transactions?limit=20', eduardo.token);
    const txCountBefore = Array.isArray(txBeforeRes.json) ? txBeforeRes.json.length : 0;

    const onDeviceRes = await apiReq('POST', '/ai/receipt/scan', eduardo.token, {
      rawExtractionJson: JSON.stringify({
        merchant: 'QA Tesco Express OnDevice',
        amount: '£5.55',
        date: '09/12/2026',
        categoryName: 'Groceries',
        lineItemsSummary: 'Meal Deal £3.90, Milk £1.65',
        confidence: 0.95,
      }),
      note: 'Split 50/50 with Monica',
      providerUsed: 'on_device',
      modelUsed: 'Gemini Nano 4 Full [TPU]',
    });

    const txAfterRes = await apiReq('GET', '/transactions?limit=20', eduardo.token);
    const txCountAfter = Array.isArray(txAfterRes.json) ? txAfterRes.json.length : 0;
    const onDeviceDraft = onDeviceRes.json?.draft;
    record(
      '13.4 On-Device Zero-Upload Draft',
      'POST /ai/receipt/scan converts on-device JSON into editable TransactionDraft (UK date + 50/50 couple split + 0 silent writes)',
      '201 + actionType=create_transaction + date=2026-12-09 + equal_split + 0 DB writes',
      `HTTP ${onDeviceRes.status} amount=${onDeviceRes.json?.extraction?.amount} date=${onDeviceRes.json?.extraction?.date} alloc=${onDeviceDraft?.payload?.allocation_mode} deltaRows=${txCountAfter - txCountBefore}`,
      (onDeviceRes.status === 200 || onDeviceRes.status === 201) &&
        onDeviceRes.json?.extraction?.amount === 5.55 &&
        onDeviceRes.json?.extraction?.date === '2026-12-09' &&
        onDeviceDraft?.actionType === 'create_transaction' &&
        onDeviceDraft?.needsConfirmation === true &&
        onDeviceDraft?.payload?.allocation_mode === 'equal_split' &&
        txCountAfter === txCountBefore,
    );

    // 4. Happy path: Real UK Receipt PNG scanned LIVE via free local Mac Ollama (gemma4:latest) vision (0 paid cloud spend)
    const receiptBase64 = fs.readFileSync(SAMPLE_RECEIPT_PNG).toString('base64');
    const liveVisionRes = await apiReq('POST', '/ai/receipt/scan', eduardo.token, {
      imageBase64: receiptBase64,
      mimeType: 'image/png',
      provider: 'auto',
      providerOrder: ['ollama'],
      strictProviderOrder: true,
    });
    const visionMerchant = String(liveVisionRes.json?.extraction?.merchant ?? '');
    const visionAmount = Number(liveVisionRes.json?.extraction?.amount ?? 0);
    record(
      '13.4 Live Local Multimodal Vision',
      'POST /ai/receipt/scan reads real UK Tesco Express £5.55 PNG via free local Mac Ollama (gemma4:latest) vision',
      '201 + providerUsed=ollama + Tesco merchant + £5.55 amount + editable draft',
      `HTTP ${liveVisionRes.status} provider=${liveVisionRes.json?.providerUsed} model=${liveVisionRes.json?.modelUsed} merchant=${JSON.stringify(visionMerchant)} amount=${visionAmount}`,
      (liveVisionRes.status === 200 || liveVisionRes.status === 201) &&
        liveVisionRes.json?.providerUsed === 'ollama' &&
        visionMerchant.toLowerCase().includes('tesco') &&
        Math.abs(visionAmount - 5.55) < 0.01 &&
        liveVisionRes.json?.draft?.needsConfirmation === true,
    );

    // 5. Security: Local Only blocks paid cloud vision with clean 503
    const profileBefore = await apiReq('GET', '/user/profile', eduardo.token);
    originalLocalOnly = Boolean(profileBefore.json?.ai_local_only ?? false);
    await apiReq('PUT', '/user/profile', eduardo.token, { ai_local_only: true });
    toggledLocalOnly = true;

    const blockedCloudVision = await apiReq('POST', '/ai/receipt/scan', eduardo.token, {
      imageBase64: receiptBase64,
      mimeType: 'image/png',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
    });
    const blockedMsg = String(blockedCloudVision.json?.message ?? '');
    record(
      '13.4 Local Only Vision Guard',
      'POST /ai/receipt/scan with ai_local_only=true blocks direct Gemini vision with clean 503',
      '503 + "Local Only mode is enabled..."',
      `HTTP ${blockedCloudVision.status} msg=${JSON.stringify(blockedMsg)}`,
      blockedCloudVision.status === 503 &&
        blockedMsg.includes('Local Only mode is enabled'),
    );
    await apiReq('PUT', '/user/profile', eduardo.token, {
      ai_local_only: originalLocalOnly,
    });
    toggledLocalOnly = false;

    // 6. Cross-Partner RLS Isolation: Monica's receipt draft editable account options NEVER include Eduardo's private accounts
    const eduAccountsRes = await apiReq('GET', '/accounts', eduardo.token);
    const monAccountsRes = await apiReq('GET', '/accounts', monica.token);
    const monAccountIds = new Set(
      (Array.isArray(monAccountsRes.json) ? monAccountsRes.json : []).map((a) => a.id),
    );
    const eduOnlyPrivateIds = (Array.isArray(eduAccountsRes.json) ? eduAccountsRes.json : [])
      .filter((a) => !a.is_joint && !monAccountIds.has(a.id))
      .map((a) => a.id);

    const monScanRes = await apiReq('POST', '/ai/receipt/scan', monica.token, {
      rawExtractionJson: JSON.stringify({
        merchant: 'Boots UK',
        amount: 9.99,
        date: '2026-12-09',
        categoryName: 'Groceries',
      }),
      providerUsed: 'on_device',
      modelUsed: 'Gemma 4 E2B (Phone)',
    });
    const monEditableAccs =
      (monScanRes.json?.draft?.editableFields ?? []).find(
        (f) => f.key === 'account_id',
      )?.options ?? [];
    const leakedEduardoAccount = monEditableAccs.some((opt) =>
      eduOnlyPrivateIds.includes(opt.value),
    );
    record(
      '13.4 Cross-Partner RLS',
      "Monica's receipt scan draft options contain 0 of Eduardo's personal accounts",
      '201 + leakedEduardoAccount=false',
      `HTTP ${monScanRes.status} eduOnlyAccounts=${eduOnlyPrivateIds.length} monDraftAccountOptions=${monEditableAccs.length} leaked=${leakedEduardoAccount}`,
      (monScanRes.status === 200 || monScanRes.status === 201) &&
        !leakedEduardoAccount,
    );
  } finally {
    if (toggledLocalOnly) {
      await apiReq('PUT', '/user/profile', eduardo.token, {
        ai_local_only: originalLocalOnly,
      });
    }
  }

  ctx.finish({
    status: 'CLEANED',
    leftoverQaRows: 0,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

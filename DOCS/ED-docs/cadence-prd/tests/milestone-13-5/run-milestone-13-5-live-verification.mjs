import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  createLiveContext,
  loadBackendEnv,
  signInUser,
} from '../_lib/live-harness.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_JSON = path.join(
  __dirname,
  'milestone-13-5-live-verification-output.json',
);

function createAuthedSupabaseClient(env, token) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

async function main() {
  const env = loadBackendEnv();
  const ctx = await createLiveContext('milestone-13-5', OUTPUT_JSON);
  const { admin, pureAnon, eduardo, monica, record, apiReq } = ctx;

  const qaEmail = `qa-public-135-${Date.now()}@cadence-verify.local`;
  let qaUserId = null;

  try {
    // 1. Unauthenticated security guards -> 401
    const unauthGet = await apiReq('GET', '/ai/credentials', null);
    const unauthPut = await apiReq('PUT', '/ai/credentials', null, {
      provider: 'openai',
      apiKey: 'sk-test-unauthenticated-1234',
    });
    const unauthTest = await apiReq('POST', '/ai/credentials/test', null, {
      provider: 'openai',
    });
    const unauthDelete = await apiReq('DELETE', '/ai/credentials/openai', null);

    record(
      '13.5 Security',
      'Unauthenticated /ai/credentials routes return 401',
      '401 on GET/PUT/POST-test/DELETE',
      `GET=${unauthGet.status} PUT=${unauthPut.status} TEST=${unauthTest.status} DEL=${unauthDelete.status}`,
      unauthGet.status === 401 &&
        unauthPut.status === 401 &&
        unauthTest.status === 401 &&
        unauthDelete.status === 401,
    );

    // 2. Super Admin verification for Eduardo & Monica
    const edProfile = await apiReq('GET', '/user/profile', eduardo.token);
    const edCreds = await apiReq('GET', '/ai/credentials', eduardo.token);
    const monProfile = await apiReq('GET', '/user/profile', monica.token);
    const monCreds = await apiReq('GET', '/ai/credentials', monica.token);

    record(
      '13.5 Super Admin Role',
      'Eduardo & Monica have super_admin role and canUseOwnerManagedAi=true',
      'Both role=super_admin and canUseOwnerManagedAi=true',
      `ed=${edProfile.json?.role}/${edCreds.json?.canUseOwnerManagedAi} mon=${monProfile.json?.role}/${monCreds.json?.canUseOwnerManagedAi}`,
      edProfile.status === 200 &&
        edProfile.json?.role === 'super_admin' &&
        edCreds.json?.role === 'super_admin' &&
        edCreds.json?.canUseOwnerManagedAi === true &&
        monProfile.status === 200 &&
        monProfile.json?.role === 'super_admin' &&
        monCreds.json?.role === 'super_admin' &&
        monCreds.json?.canUseOwnerManagedAi === true,
    );

    // 3. Create isolated temporary public QA user
    const created = await admin.auth.admin.createUser({
      email: qaEmail,
      password: `QaTemp135!${Date.now()}`,
      email_confirm: true,
    });
    if (created.error || !created.data?.user?.id) {
      throw new Error(
        `Failed to create temporary QA user: ${created.error?.message}`,
      );
    }
    qaUserId = created.data.user.id;

    // Ensure profile row exists for QA user with default role='user'
    await admin
      .from('profiles')
      .upsert(
        { id: qaUserId, first_name: 'QA', last_name: 'PublicUser' },
        { onConflict: 'id' },
      );

    const authClient = createClient(
      env.SUPABASE_URL,
      env.SUPABASE_PUBLISHABLE_KEY,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      },
    );
    const qaSession = await signInUser(admin, authClient, qaEmail);

    // 4. Verify new public user defaults to role='user' and canUseOwnerManagedAi=false
    const qaProfile = await apiReq('GET', '/user/profile', qaSession.token);
    const qaCreds = await apiReq('GET', '/ai/credentials', qaSession.token);
    record(
      '13.5 Public User Default',
      'New public user defaults to role=user and canUseOwnerManagedAi=false',
      'role=user, canUseOwnerManagedAi=false',
      `profile.role=${qaProfile.json?.role} creds.role=${qaCreds.json?.role} ownerAi=${qaCreds.json?.canUseOwnerManagedAi}`,
      qaProfile.status === 200 &&
        qaProfile.json?.role === 'user' &&
        qaCreds.status === 200 &&
        qaCreds.json?.role === 'user' &&
        qaCreds.json?.canUseOwnerManagedAi === false,
    );

    // 5. Verify GET /ai/models hides owner API keys and Mac Ollama host from public user
    const qaModels = await apiReq('GET', '/ai/models', qaSession.token);
    const qaProviders = qaModels.json?.providers;
    record(
      '13.5 Zero Diagnostic Leakage',
      'GET /ai/models for public user leaks zero owner config or Mac Ollama host',
      'openai=false, gemini=false, ollama.reachable=false, activeHost=null',
      `openai=${qaProviders?.openai?.configured} gemini=${qaProviders?.gemini?.configured} ollama=${qaProviders?.ollama?.reachable} host=${qaProviders?.ollama?.activeHost}`,
      qaModels.status === 200 &&
        qaProviders?.openai?.configured === false &&
        qaProviders?.gemini?.configured === false &&
        qaProviders?.ollama?.reachable === false &&
        qaProviders?.ollama?.activeHost === null,
    );

    // 6. Anti-Escalation #1: API PUT /user/profile rejects role field
    const escalateApiRes = await apiReq('PUT', '/user/profile', qaSession.token, {
      role: 'super_admin',
    });
    const afterApiEscalate = await apiReq('GET', '/user/profile', qaSession.token);
    record(
      '13.5 Anti-Escalation (API)',
      'PUT /user/profile with { role: "super_admin" } is rejected and role stays user',
      'HTTP 400 and role=user',
      `HTTP ${escalateApiRes.status}, role=${afterApiEscalate.json?.role}`,
      escalateApiRes.status === 400 && afterApiEscalate.json?.role === 'user',
    );

    // 7. Anti-Escalation #2: Direct PostgREST UPDATE on profiles.role blocked by PostgreSQL trigger
    const qaSupa = createAuthedSupabaseClient(env, qaSession.token);
    const directEscalate = await qaSupa
      .from('profiles')
      .update({ role: 'super_admin' })
      .eq('id', qaUserId);
    const afterDbEscalate = await admin
      .from('profiles')
      .select('role')
      .eq('id', qaUserId)
      .single();
    record(
      '13.5 Anti-Escalation (DB Trigger)',
      'Direct PostgREST UPDATE profiles SET role="super_admin" blocked by trigger (42501)',
      'PostgreSQL error 42501 and role=user',
      `code=${directEscalate.error?.code} role=${afterDbEscalate.data?.role}`,
      Boolean(directEscalate.error) &&
        directEscalate.error?.code === '42501' &&
        afterDbEscalate.data?.role === 'user',
    );

    // 8. Zero Owner Quota Leakage: Chat & Receipt Vision return 503 for public user without BYOK
    const qaChatAuto = await apiReq('POST', '/ai/chat', qaSession.token, {
      message: 'How much did I spend this month?',
      provider: 'auto',
    });
    const qaChatOpenAi = await apiReq('POST', '/ai/chat', qaSession.token, {
      message: 'Hello',
      provider: 'openai',
      model: 'gpt-5.4-mini',
    });
    const qaReceipt = await apiReq('POST', '/ai/receipt/scan', qaSession.token, {
      imageBase64:
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      mimeType: 'image/png',
      provider: 'auto',
    });
    record(
      '13.5 Zero Owner Quota Leakage',
      'Public user without BYOK gets 503 across auto chat, direct OpenAI chat, and vision receipt scan',
      '503 on all 3 endpoints',
      `autoChat=${qaChatAuto.status} directOpenAi=${qaChatOpenAi.status} receiptVision=${qaReceipt.status}`,
      qaChatAuto.status === 503 &&
        qaChatOpenAi.status === 503 &&
        qaReceipt.status === 503,
    );

    // 9. BYOK AES-256-GCM Encryption + Masked Preview Only
    const rawSecret = 'sk-proj-qa135-secret-99887766';
    const saveOpenAi = await apiReq('PUT', '/ai/credentials', qaSession.token, {
      provider: 'openai',
      apiKey: rawSecret,
    });
    const saveBodyText = JSON.stringify(saveOpenAi.json ?? {});
    const dbCredCheck = await admin
      .from('user_ai_credentials')
      .select('provider, encrypted_secret, masked_preview')
      .eq('user_id', qaUserId)
      .eq('provider', 'openai')
      .single();

    record(
      '13.5 BYOK Encryption',
      'PUT /ai/credentials encrypts OpenAI key with AES-256-GCM (v1:...) and returns masked preview only',
      'HTTP 200, maskedPreview=sk-p••••7766, ciphertext v1:..., 0 plaintext in response or DB',
      `HTTP ${saveOpenAi.status} preview=${saveOpenAi.json?.credentials?.openai?.maskedPreview} prefix=${String(dbCredCheck.data?.encrypted_secret ?? '').slice(0, 3)}`,
      saveOpenAi.status === 200 &&
        saveOpenAi.json?.credentials?.openai?.configured === true &&
        saveOpenAi.json?.credentials?.openai?.maskedPreview === 'sk-p••••7766' &&
        !saveBodyText.includes(rawSecret) &&
        String(dbCredCheck.data?.encrypted_secret ?? '').startsWith('v1:') &&
        !String(dbCredCheck.data?.encrypted_secret ?? '').includes(rawSecret),
    );

    // 10. Strict Owner-Only RLS Matrix on public.user_ai_credentials
    const anonSelect = await pureAnon
      .from('user_ai_credentials')
      .select('*')
      .eq('user_id', qaUserId);
    const edSupa = createAuthedSupabaseClient(env, eduardo.token);
    const monSupa = createAuthedSupabaseClient(env, monica.token);
    const edSelect = await edSupa
      .from('user_ai_credentials')
      .select('*')
      .eq('user_id', qaUserId);
    const monSelect = await monSupa
      .from('user_ai_credentials')
      .select('*')
      .eq('user_id', qaUserId);
    const qaSelfSelect = await qaSupa
      .from('user_ai_credentials')
      .select('id, provider, masked_preview')
      .eq('user_id', qaUserId);

    const anonBlockedOrEmpty =
      Boolean(anonSelect.error) || (anonSelect.data?.length ?? 0) === 0;
    const edRows = edSelect.data?.length ?? 0;
    const monRows = monSelect.data?.length ?? 0;
    const qaSelfRows = qaSelfSelect.data?.length ?? 0;

    record(
      '13.5 Owner-Only RLS Matrix',
      'user_ai_credentials visible ONLY to owner (anon blocked/0, Eduardo 0, Monica 0, owner 1)',
      'anon=0/blocked, eduardo=0, monica=0, owner=1',
      `anonBlockedOrEmpty=${anonBlockedOrEmpty} eduardo=${edRows} monica=${monRows} owner=${qaSelfRows}`,
      anonBlockedOrEmpty && edRows === 0 && monRows === 0 && qaSelfRows === 1,
    );

    // 11. SSRF URL Guard -> 400 Bad Request
    const ssrfMeta = await apiReq('PUT', '/ai/credentials', qaSession.token, {
      provider: 'ollama',
      baseUrl: 'http://169.254.169.254/latest/meta-data',
    });
    const ssrfPublicHttp = await apiReq('PUT', '/ai/credentials', qaSession.token, {
      provider: 'ollama',
      baseUrl: 'http://ollama.public.example.com:11434',
    });
    const ssrfCreds = await apiReq('PUT', '/ai/credentials', qaSession.token, {
      provider: 'ollama',
      baseUrl: 'http://user:pass@192.168.1.55:11434',
    });

    record(
      '13.5 SSRF Guard',
      'Blocks AWS/GCP metadata IP, plain HTTP public URL, and embedded URL credentials',
      '400 on all 3 malicious URLs',
      `meta=${ssrfMeta.status} publicHttp=${ssrfPublicHttp.status} embeddedCreds=${ssrfCreds.status}`,
      ssrfMeta.status === 400 &&
        ssrfPublicHttp.status === 400 &&
        ssrfCreds.status === 400,
    );

    // 12. Personal LAN Ollama Save + 1-Tap Test + Remove
    const saveLan = await apiReq('PUT', '/ai/credentials', qaSession.token, {
      provider: 'ollama',
      baseUrl: 'http://192.168.1.55:11434/api/chat',
    });
    const testLan = await apiReq('POST', '/ai/credentials/test', qaSession.token, {
      provider: 'ollama',
    });
    const delOpenAi = await apiReq(
      'DELETE',
      '/ai/credentials/openai',
      qaSession.token,
    );
    const delOllama = await apiReq(
      'DELETE',
      '/ai/credentials/ollama',
      qaSession.token,
    );

    record(
      '13.5 LAN Ollama & Delete',
      'Saves LAN Ollama normalized as direct_lan, passes 1-tap test, and deletes both credentials cleanly',
      'save=200 direct_lan, test=ok direct_lan, delete clears both',
      `save=${saveLan.status}/${saveLan.json?.credentials?.ollama?.connectionMode} test=${testLan.status}/${testLan.json?.ok} delOpenAi=${delOpenAi.json?.credentials?.openai?.configured} delOllama=${delOllama.json?.credentials?.ollama?.configured}`,
      saveLan.status === 200 &&
        saveLan.json?.credentials?.ollama?.connectionMode === 'direct_lan' &&
        saveLan.json?.credentials?.ollama?.baseUrl === 'http://192.168.1.55:11434' &&
        (testLan.status === 200 || testLan.status === 201) &&
        testLan.json?.ok === true &&
        testLan.json?.connectionMode === 'direct_lan' &&
        delOpenAi.status === 200 &&
        delOpenAi.json?.credentials?.openai?.configured === false &&
        delOllama.status === 200 &&
        delOllama.json?.credentials?.ollama?.configured === false,
    );
  } finally {
    let leftoverCreds = 0;
    let leftoverProfiles = 0;
    let leftoverAuthUser = false;

    if (qaUserId) {
      await admin.from('user_ai_credentials').delete().eq('user_id', qaUserId);
      await admin.from('profiles').delete().eq('id', qaUserId);
      await admin.auth.admin.deleteUser(qaUserId);

      const credsCheck = await admin
        .from('user_ai_credentials')
        .select('id')
        .eq('user_id', qaUserId);
      const profileCheck = await admin
        .from('profiles')
        .select('id')
        .eq('id', qaUserId);
      const userCheck = await admin.auth.admin.getUserById(qaUserId);

      leftoverCreds = credsCheck.data?.length ?? 0;
      leftoverProfiles = profileCheck.data?.length ?? 0;
      leftoverAuthUser = Boolean(userCheck.data?.user?.id);
    }

    const cleaned =
      leftoverCreds === 0 && leftoverProfiles === 0 && !leftoverAuthUser;

    ctx.finish({
      status: cleaned ? 'CLEANED' : 'LEFTOVER_DETECTED',
      qaUserIdDeleted: qaUserId,
      leftoverQaCredentials: leftoverCreds,
      leftoverQaProfiles: leftoverProfiles,
      leftoverQaAuthUser: leftoverAuthUser,
    });
  }
}

main().catch((err) => {
  console.error('Fatal error running milestone-13-5 live verification:', err);
  process.exit(1);
});

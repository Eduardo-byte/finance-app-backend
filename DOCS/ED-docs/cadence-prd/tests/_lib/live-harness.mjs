import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const BACKEND_ROOT = path.resolve(__dirname, '../../../../..');

export function loadBackendEnv() {
  const envPath = path.join(BACKEND_ROOT, '.env');
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match) {
      out[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
    }
  }
  return out;
}

export async function signInUser(admin, authClient, email) {
  const link = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (link.error) {
    throw new Error(`Failed generating link for ${email}: ${link.error.message}`);
  }
  const verified = await authClient.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'magiclink',
  });
  if (verified.error || !verified.data.session) {
    throw new Error(`Failed verifying session for ${email}: ${verified.error?.message}`);
  }
  return {
    token: verified.data.session.access_token,
    userId: verified.data.user.id,
  };
}

export async function createLiveContext(phaseName, outputJsonPath) {
  const env = loadBackendEnv();
  const port = Number(process.env.VERIFY_PORT || '3979');
  const externalBaseUrl = process.env.VERIFY_BASE_URL || '';
  const baseUrl = externalBaseUrl || `http://127.0.0.1:${port}`;

  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const authClient = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const pureAnon = createClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let server = null;
  if (!externalBaseUrl) {
    server = spawn('node', ['dist/main.js'], {
      cwd: BACKEND_ROOT,
      env: { ...process.env, ...env, PORT: String(port) },
      stdio: 'ignore',
    });
  }

  const stopServer = () => {
    if (!server) return;
    try {
      server.kill('SIGTERM');
    } catch {
      // ignore
    }
    server = null;
  };
  process.on('exit', stopServer);

  let healthy = false;
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.ok) {
        healthy = true;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  if (!healthy) {
    stopServer();
    throw new Error(`Local NestJS server failed to start on ${baseUrl}`);
  }

  const primaryEmail =
    process.env.VERIFY_PRIMARY_EMAIL ||
    env.VERIFY_PRIMARY_EMAIL ||
    'primary-member@example.com';
  const partnerEmail =
    process.env.VERIFY_PARTNER_EMAIL ||
    env.VERIFY_PARTNER_EMAIL ||
    'partner-member@example.com';

  const eduardo = await signInUser(admin, authClient, primaryEmail);
  const monica = await signInUser(admin, authClient, partnerEmail);

  const results = [];

  function record(category, name, expected, actual, passed, detail = '') {
    results.push({
      index: results.length + 1,
      category,
      name,
      expected,
      actual,
      passed: Boolean(passed),
      detail,
    });
    const tag = passed ? 'PASS' : 'FAIL';
    console.log(
      `[${tag}] #${results.length} (${category}) ${name} -> ${actual}${detail ? ` | ${detail}` : ''}`,
    );
  }

  async function apiReq(method, urlPath, token, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { status: res.status, json };
  }

  function finish(teardownProof) {
    stopServer();
    const passedCount = results.filter((r) => r.passed).length;
    const failedCount = results.filter((r) => !r.passed).length;
    const summary = {
      phase: phaseName,
      executedAt: new Date().toISOString(),
      baseUrl,
      totalChecks: results.length,
      passed: passedCount,
      failed: failedCount,
      teardownProof,
      checks: results,
    };
    fs.writeFileSync(outputJsonPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log(`\n=== ${phaseName} SUMMARY ===`);
    console.log(`Passed: ${passedCount}/${results.length} | Failed: ${failedCount}`);
    console.log('TEARDOWN_PROOF:', JSON.stringify(teardownProof));
    if (failedCount > 0 || teardownProof.status !== 'CLEANED') {
      process.exit(1);
    }
  }

  return {
    baseUrl,
    admin,
    pureAnon,
    eduardo,
    monica,
    record,
    apiReq,
    stopServer,
    finish,
  };
}

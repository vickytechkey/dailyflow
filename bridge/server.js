// Zero-dependency local bridge that lets the DayFlow AI mobile app
// consume your Google (agy), ChatGPT/OpenAI (codex), and Claude (claude)
// subscriptions via the official local CLIs — exact same pattern as Paperclip.
//
// Run: node bridge/server.js
// Emulator URL: http://10.0.2.2:8787
// Phone on same Wi-Fi: http://<YOUR_PC_LOCAL_IP>:8787

const http = require('http');
const { spawn } = require('child_process');

const PORT = Number(process.env.BRIDGE_PORT || 8787);
const AUTH_TOKEN = process.env.BRIDGE_AUTH_TOKEN || '';

const PROVIDERS = {
  google: {
    cmd: 'agy',
    models: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    args: (prompt, model) => (model ? ['--model', model, '-p', prompt] : ['-p', prompt]),
  },
  anthropic: {
    cmd: 'claude',
    models: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    args: (prompt, model) => (model ? ['--model', model, '-p', prompt] : ['-p', prompt]),
  },
  openai: {
    cmd: 'codex',
    models: ['gpt-5', 'o4-mini', 'gpt-4o'],
    args: (prompt, model) => (model ? ['exec', '-m', model, prompt] : ['exec', prompt]),
  },
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function runCli(provider, prompt, model) {
  const spec = PROVIDERS[provider] || PROVIDERS.google;
  return new Promise((resolve, reject) => {
    const child = spawn(spec.cmd, spec.args(prompt, model), {
      shell: true,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${spec.cmd} timed out after 90s`));
    }, 90000);

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && stdout.trim()) resolve(stdout.trim());
      else reject(new Error(stderr.trim() || `${spec.cmd} exited with code ${code}`));
    });
  });
}

function isAuthorized(req) {
  if (!AUTH_TOKEN) return true;
  const header = req.headers.authorization || '';
  return header === `Bearer ${AUTH_TOKEN}`;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return sendJson(res, 204, {});

  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, {
      ok: true,
      mode: 'multi-subscription-bridge',
      providers: Object.keys(PROVIDERS),
      authRequired: Boolean(AUTH_TOKEN),
    });
  }

  if (req.method === 'GET' && req.url === '/api/models') {
    if (!isAuthorized(req)) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }
    const models = Object.fromEntries(
      Object.entries(PROVIDERS).map(([k, v]) => [k, v.models])
    );
    return sendJson(res, 200, { ok: true, models });
  }

  if (req.method === 'POST' && req.url === '/api/ai') {
    if (!isAuthorized(req)) {
      return sendJson(res, 401, { ok: false, error: 'Unauthorized' });
    }
    let body = '';
    req.on('data', (chunk) => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const { provider = 'google', model, prompt } = JSON.parse(body || '{}');
        if (!prompt || typeof prompt !== 'string') {
          return sendJson(res, 400, { ok: false, error: 'Missing prompt' });
        }
        const text = await runCli(provider, prompt, model);
        return sendJson(res, 200, { ok: true, provider, model: model || 'default', text });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message });
      }
    });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`DayFlow AI Multi-Subscription Bridge listening on http://0.0.0.0:${PORT}`);
  console.log(`Providers: google (agy), openai (codex), anthropic (claude)`);
  console.log(`Android Emulator URL: http://10.0.2.2:${PORT}`);
});

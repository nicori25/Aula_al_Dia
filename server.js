const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const webPush = require('web-push');

const dataDir = process.env.AULA_DATA_DIR || path.join(__dirname, '.aula-data');
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const storePath = path.join(dataDir, 'push.json');

function save() {
  fs.writeFileSync(storePath + '.tmp', JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(storePath + '.tmp', storePath);
}

const state = fs.existsSync(storePath)
  ? JSON.parse(fs.readFileSync(storePath, 'utf8'))
  : { keys: webPush.generateVAPIDKeys(), clients: {} };
save();
webPush.setVapidDetails(process.env.AULA_PUSH_CONTACT || 'mailto:admin@example.com',
  state.keys.publicKey, state.keys.privateKey);

const pushHosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com',
  'web.push.apple.com', 'push.services.mozilla.com']);
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};
const assets = new Map(Object.entries(files).map(([url, [file, type]]) =>
  [url, { body: fs.readFileSync(path.join(__dirname, 'public', file)), type }]));

function validSubscription(subscription) {
  try {
    const url = new URL(subscription.endpoint);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (pushHosts.has(url.hostname) || url.hostname.endsWith('.notify.windows.com') ||
       url.hostname.endsWith('.push.apple.com')) &&
      /^[\w-]{87}$/.test(subscription.keys.p256dh) && /^[\w-]{22}$/.test(subscription.keys.auth);
  } catch {
    return false;
  }
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > 128 * 1024) throw new Error('Body too large');
  }
  return JSON.parse(body);
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'self'");
  const pathname = request.url.split('?')[0];

  if (request.method === 'GET') {
    if (pathname === '/api/push/key') return json(response, 200, { key: state.keys.publicKey });
    const asset = assets.get(pathname);
    if (!asset) return json(response, 404, { error: 'Página no encontrada' });
    response.writeHead(200, { 'Content-Type': asset.type, 'Cache-Control': 'no-cache' });
    const body = pathname === '/'
      ? asset.body.toString().replace('data-push="local"', 'data-push="server"')
      : asset.body;
    return response.end(body);
  }

  if (pathname !== '/api/push' || request.method !== 'POST') {
    return json(response, 404, { error: 'Ruta no encontrada' });
  }
  if (request.headers['sec-fetch-site'] === 'cross-site' ||
      request.headers['content-type'] !== 'application/json') {
    return json(response, 403, { error: 'Solicitud no permitida' });
  }

  let input;
  try {
    input = await readJson(request);
  } catch {
    return json(response, 400, { error: 'Solicitud inválida' });
  }
  if (!input || !Array.isArray(input.jobs) || input.jobs.length > 500 ||
      !validSubscription(input.subscription)) {
    return json(response, 400, { error: 'Suscripción o recordatorios inválidos' });
  }
  const id = typeof input.id === 'string' && /^[0-9a-f-]{36}$/.test(input.id) ? input.id : randomUUID();
  const current = state.clients[id];
  if (current && current.subscription.endpoint !== input.subscription.endpoint) {
    return json(response, 403, { error: 'La suscripción cambió' });
  }
  const now = Date.now();
  const sent = (current?.sent || []).filter(item => item.until > now);
  const jobs = input.jobs.filter(job => job && typeof job.id === 'string' && job.id.length <= 100 &&
    typeof job.title === 'string' && job.title.length <= 100 &&
    Number.isSafeInteger(job.at) && Number.isSafeInteger(job.due) && job.due > now &&
    job.due - job.at > 0 && job.due - job.at <= 86400000 &&
    !sent.some(item => item.id === job.id));
  if (input.disable) delete state.clients[id];
  else state.clients[id] = { subscription: input.subscription, jobs, sent };
  save();
  json(response, 200, { id });
});

let checking = false;
async function deliverReminders() {
  if (checking) return;
  checking = true;
  try {
    const now = Date.now();
    for (const [id, client] of Object.entries(state.clients)) {
      const { subscription, jobs } = client;
      for (const job of jobs) {
        if (!state.clients[id]?.jobs.some(item => item.id === job.id)) continue;
        if (job.at > now) continue;
        if (job.due > now) {
          try {
            await webPush.sendNotification(subscription, JSON.stringify({ title: job.title, id: job.id }), {
              TTL: Math.ceil((job.due - now) / 1000), timeout: 10000,
              proxy: process.env.HTTPS_PROXY || process.env.https_proxy,
            });
          } catch (error) {
            if (error.statusCode === 404 || error.statusCode === 410) {
              delete state.clients[id];
              save();
              break;
            }
            console.error('El proveedor rechazó un aviso:', error.statusCode || error.code || 'error de red');
            continue;
          }
        }
        const latest = state.clients[id];
        if (!latest) break;
        latest.jobs = latest.jobs.filter(item => item.id !== job.id);
        if (job.due > now) latest.sent.push({ id: job.id, until: job.due });
        save();
      }
    }
  } finally {
    checking = false;
  }
}

setInterval(() => deliverReminders().catch(error => console.error(error.message)), 15000).unref();
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Aula al Día está escuchando en el puerto', server.address().port);
});

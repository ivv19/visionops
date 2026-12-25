import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { port: { type: 'string', default: '5194' }, 'no-open': { type: 'boolean' } } });
const port = Number(values.port);
if (!/^\d{1,5}$/.test(values.port) || port < 1024 || port > 65535) throw new Error('Port must be between 1024 and 65535.');

const host = `127.0.0.1:${port}`;
const origin = `http://${host}`;
const root = await realpath(fileURLToPath(new URL('./app/', import.meta.url)));
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/plain; charset=utf-8'], ['.ts', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.ico', 'image/x-icon'],
]);

function respond(res, status) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }).end();
}

function isInsideApp(file) {
  const path = relative(root, file);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

async function serve(req, res) {
  if (req.headers.host !== host) return respond(res, 403);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return respond(res, 405);
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, origin).pathname);
    if (/[\\\u0000:]/u.test(pathname)) return respond(res, 400);
  } catch {
    return respond(res, 400);
  }

  const requested = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (!isInsideApp(requested)) return respond(res, 404);
  const contentType = contentTypes.get(extname(requested).toLowerCase());
  if (!contentType) return respond(res, 404);

  let file;
  let info;
  try {
    file = await realpath(requested);
    if (!isInsideApp(file)) return respond(res, 404);
    info = await stat(file);
    if (!info.isFile()) return respond(res, 404);
  } catch {
    return respond(res, 404);
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': info.size,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src data:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  if (req.method === 'HEAD') return res.end();
  const body = createReadStream(file);
  body.on('error', () => res.destroy());
  res.on('close', () => body.destroy());
  body.pipe(res);
}

const server = createServer((req, res) => {
  serve(req, res).catch(() => {
    if (res.headersSent) res.destroy();
    else respond(res, 500);
  });
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `${origin} is already in use. Close the running pilot or choose --port.` : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`VisionOps: ${origin}/`);
  console.log('Keep this window open. Close it or press Ctrl+C to stop VisionOps.');

  if (!values['no-open'] && process.platform === 'win32') {
    const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', `${origin}/`], { stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.log('Open the URL above in Edge, Chrome, or Firefox.'));
  }
});

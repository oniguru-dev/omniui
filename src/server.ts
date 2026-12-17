/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import { Elysia } from 'elysia';
import { staticPlugin } from '@elysiajs/static';
import { rateLimit } from 'elysia-rate-limit';
import { dim, red, yellow } from 'colorette';

import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'os';
import { pkgRoot, projectRoot } from './libs/paths';
import { getConfig } from './libs/config';
import { fileToRoute } from './plugins/router.plugin';
import { registerApiRoutes } from './libs/api';
import { renderPageToHtml } from './libs/ssr';

function getIp(req: any): string {
  return req.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim()
    || req.headers?.get?.('x-real-ip')
    || 'unknown';
}

// version

const PKG_DIR = pkgRoot();
const ROOT = projectRoot();

declare const __bundle__: boolean | undefined;
declare const __version__: string | undefined;

const BUNDLE = typeof __bundle__ !== "undefined"
  ? __bundle__ : process.env.NODE_ENV === "bundle";

const VERSION = typeof __version__ !== "undefined" ? __version__ : (() => { try {
  return JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf-8')).version;
} catch { return '.Indev' }; })();

export async function main() {
  const config = getConfig(ROOT);
  const serve: Record<string, unknown> = {
    routes: { "/api": false, "/api/*": false }
  };

  if (typeof config.development === 'boolean')
    serve.development = config.development;

  const app = new Elysia({ serve,
    nativeStaticResponse: true, precompile: true, aot: true,
    strictPath: config.routing?.trailingSlash ?? false,
    seed: { value: 'this.framework' }
  })

  // Rate Limit

  .use(rateLimit({
    duration: config.rateLimit?.duration ?? 60000,
    max: config.rateLimit?.max ?? 127, scoping: 'global',
    headers: true, generator: (req) => getIp(req),
  }))

  // XSS-protection & CSP, HSTS + SSR

  .onAfterHandle(async ({ set, request, responseValue: response }) => {
    Object.assign(set.headers, {
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'X-XSS-Protection': '1; mode=block', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    });

    if (response instanceof Response
      && response.headers.get('content-type')?.includes('text/html')
    ) {
      const html = await response.text();

      if (html.includes('<div id="root"></div>')) {
        const pathname = new URL(request.url).pathname;
        const ssr = await renderPageToHtml(ROOT, pathname, html);
        return new Response(ssr, { status: response.status, headers: response.headers });
      }

      return new Response(html, { status: response.status, headers: response.headers });
    }
  })

  // Error Boundary

  .onError(async ({ code, error, set, request }) => {
    if (code === 'NOT_FOUND' && !BUNDLE) {
      const pathname = decodeURIComponent(
        new URL(request.url).pathname
      );

      if (!pathname.includes('..')) {
        const file = Bun.file(join(ROOT, 'public', pathname));
        if (await file.exists()) return new Response(file);
      }
    }

    if (code === 'INTERNAL_SERVER_ERROR') {
      set.status = 500;
      if (!BUNDLE) console.error('[Server]', error);
      return { error: 'Internal server error' };
    }
  })

  // RSC

  .post('/_bun/rsc', async ({ body, status }) => {
    try {
      const { id, args } = body as { id: string; args: any[] };

      if (!id || typeof id !== 'string')
        return status(400, { error: 'Invalid ID' });

      if (id.length > 512)
        return status(400, { error: 'ID is too long' });

      const colonIdx = id.indexOf(':'); if (colonIdx === -1)
        return status(400, { error: 'Invalid ID format' });

      const modulePath = id.slice(0, colonIdx);
      const functionName = id.slice(colonIdx + 1);

      if (!modulePath.startsWith('app/') || modulePath.includes('..') || modulePath.includes('\0'))
        return status(403, { error: 'Access denied' });
      if (!functionName || !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(functionName))
        return status(400, { error: 'Invalid function name' });

      const resolve = join(ROOT, modulePath);
      const source = readFileSync(resolve, 'utf-8');

      if (!/^\s*['"]use server['"]/.test(source)) {
        return status(403, { error: 'Module is not a server action' });
      }

      const resolved = join(ROOT, modulePath);
      const root = ROOT;

      if (!resolved.startsWith(root))
        return status(403, { error: 'Access denied' });

      if (!Array.isArray(args) || args.length > 16)
        return status(400, { error: 'Invalid args' });

      const parse = JSON.parse(JSON.stringify(args));

      const module = await import(resolved);
      if (typeof module[functionName] !== 'function')
        return status(400, { error: 'Function not found' });

      const result = await module[functionName](...parse);
      return { result };
    } catch (err: any) {
      if (!BUNDLE) console.error('[RSC] Error:', err);
      return status(500, { error: 'Internal server error' });
    }
  })

  const getDirectory = (dir: string) => BUNDLE
    && existsSync(join(ROOT, 'dist', dir))
    ? join(ROOT, 'dist', dir) : join(ROOT, dir);

  const source = getDirectory('app');
  const isSource = source === join(ROOT, 'app');

  const required = isSource
    ? ['index.html', 'index.css', 'index.tsx']
    : ['index.html'];

  const missing = required.filter(file =>
    !existsSync(join(source, file))
  );

  if (missing.length > 0) {
    console.error(`\n  ${red('✕')}  Missing required files in ${isSource ? 'app' : 'dist/app'}: ${missing.join(', ')}\n`);
    process.exit(1);
  }

  if (!isSource) {
    const file = join(source, 'index.html');
    const html = () => new Response(Bun.file(file), {
      headers: { 'content-type': 'text/html; charset=utf-8' }
    });

    app.get('/', html);
    const pages = join(ROOT, 'app');

    if (existsSync(pages)) {
      for await (const file of new Bun.Glob('**/page.{ts,tsx}')
        .scan({ cwd: pages, onlyFiles: true })
      ) {
        const segments = file.replace(/\\/g, '/').split('/');
        if (segments.slice(0, -1).some(s => s.startsWith('_'))) continue;
        app.get(fileToRoute(file, config.routing?.strictCase ?? false), html);
      }
    }
  }

  // middleware

  const middleware = join(ROOT, 'middleware.ts');

  if (await Bun.file(middleware).exists()) {
    const mod = await import(middleware);
    const codepoint = mod.default;
    if (codepoint) app.use(codepoint);
  }

  // api routes

  const api = join(ROOT, 'app', 'api.routes.ts');

  if (await Bun.file(api).exists()) {
    const mod = await import(api);
    const plugin = mod.default;
    if (plugin) app.use(plugin);
  }

  // routes

  const assets = getDirectory('public');

  if (existsSync(assets)) {
    const opts = {
      assets, prefix: '', maxAge: 31536000,
      directive: 'must-revalidate', alwaysStatic: true
    } as const;

    app.use(!BUNDLE
      ? await staticPlugin(opts)
      : staticPlugin(opts)
    );
  }

  const opts = {
    assets: source, prefix: isSource ? '**' : '',
    indexHTML: true, bunFullstack: isSource
  } as const;

  app.use(!BUNDLE
    ? await staticPlugin(opts)
    : staticPlugin(opts)
  );

  const path = join(ROOT, 'app', 'middleware.ts');

  if (existsSync(path)) {
    const mod = await import(path);
    const handler = mod.default || mod.middleware;
    if (typeof handler === 'function')
    app.onBeforeHandle((ctx) => handler(ctx));
  }

  await registerApiRoutes(app, ROOT);
  return { app, config };
}

// ── CLI ──

let session: any = null;

let localUrl = '';
let networkUrl: string | null = null;

let proxyPort: number | null = null;
let proxyIp: string | null = null;

function getLocalIP(): string | null {
  for (const name of Object.keys(networkInterfaces()))
    for (const iface of networkInterfaces()[name] ?? [])
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
  return null;
}

function openBrowser(url: string) {
  const cmd = process.platform === 'darwin' ? 'open'
    : process.platform === 'win32' ? 'start' : 'xdg-open';
  try { Bun.spawn([cmd, url]); } catch {}
}

function clearConsole() {
  process.stdout.write('\x1Bc');
}

const accent = '\x1b[38;2;128;64;255m';
const reset = '\x1b[0m';

function printBanner(local: string, network: string | null) {
  console.log(`
  ${accent}  Omni UI${reset} ${dim(`v${VERSION}`)}

  ${accent}  →${reset} Local:   ${accent}${local}${reset}${network ? `\n  ${accent}  →${reset} Network: ${accent}${network}${reset}` : ''}
  ${dim('  press h to show help')}
  `);
}

function printHelp() {
  console.log(`
  ${dim('  Shortcuts')}

  ${accent}  r${reset}  restart server
  ${accent}  u${reset}  show server url
  ${accent}  o${reset}  open in browser
  ${accent}  c${reset}  clear console
  ${accent}  h${reset}  show this help
  ${accent}  q${reset}  quit server
  `);
}

function cleanUPnP() {
  if (!proxyPort || !proxyIp) return; try {
    Bun.spawn([
      'netsh', 'interface', 'portproxy', 'delete', 'v4tov4',
      'listenaddress=0.0.0.0', `listenport=${proxyPort}`,
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    console.warn('[UPnP] portproxy unavailable');
  }
}

function shutdown() {
  if (process.stdin.isTTY) {
    try { process.stdin.setRawMode(false); } catch {}
    process.stdin.pause();
  }

  if (session) {
    session.stop(true);
    session = null;
  }

  cleanUPnP();
}

process.on('exit', shutdown);
process.on('SIGTERM', () => { shutdown(); process.exit(0); });
process.on('SIGINT', () => { shutdown(); process.exit(0); });

async function startServer() {
  if (session) {
    session.stop(); session = null;
    cleanUPnP(); // cleanup portproxy
  };

  const { app, config } = await main();
  const host = config.hostname ?? (!BUNDLE ? '127.0.0.1'
    : (config.local ? '127.0.0.1' : '0.0.0.0'));
  const port = config.port ?? 8080;

  session = app.listen({ port, hostname: host });
  localUrl = `http://localhost:${port}`;
  const ip = config.local ? null : getLocalIP();
  networkUrl = ip ? `http://${ip}:${port}` : null;

  if (config.upnp && ip) {
    const asPort = /^\d{1,5}$/.test(String(port)); // port forwarding
    const asIp = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ip);

    if (asIp && asPort) { try {
      const proc = Bun.spawn([
        'netsh', 'interface', 'portproxy', 'add', 'v4tov4',
        'listenaddress=0.0.0.0', `listenport=${port}`,
        `connectaddress=${ip}`, `connectport=${port}`,
      ], { stdio: ['ignore', 'pipe', 'pipe'] });

      const exitCode = await proc.exited; if (exitCode !== 0) {
        const err = await new Response(proc.stderr).text();
        console.warn(`[UPnP] portproxy failed (code ${exitCode}):`, err.trim());
      } else {
        proxyPort = port;
        proxyIp = ip;
      }
    } catch (e) {
      console.warn('[UPnP] portproxy unavailable:', e);
    }; }
  }

  clearConsole(); printBanner(
    localUrl, networkUrl
  );

  if (config.browser) setTimeout(
    () => openBrowser(localUrl), 500
  );
}

startServer().then(() => {
  if (!process.stdin.isTTY) return;
  process.stdin.setRawMode?.(true); process.stdin.resume(); // raw mode
  process.stdin.setEncoding('utf-8'); process.stdin.on('data', (key: string) => {
    if (key === '\x03') {
      console.log(`\n  ${red('✕')}  Exiting server...\n`);
      shutdown(); process.exit(0);
    }

    switch (key) {
      case 'r':
        console.log(`\n  ${yellow('↻')}  Restarting server...\n`);
        startServer(); break; // restart server
      case 'u':
        console.log(`\n  ${accent}→${reset}  ${localUrl}${networkUrl ? `\n  ${accent}→${reset}  ${networkUrl}` : ''}\n`);
        break; // show server url
      case 'o':
        openBrowser(localUrl); break; // open in browser
      case 'c':
        clearConsole(); printBanner(localUrl, networkUrl); break;
      case 'h':
        printHelp(); break; // show help
      case 'q':
        console.log(`\n  ${red('✕')}  Exiting server...\n`);
        shutdown(); process.exit(0); break;
    }
  });
});

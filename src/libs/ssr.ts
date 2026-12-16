import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { h } from 'preact';
import renderToString from 'preact-render-to-string';
import { fileToRoute } from '../plugins/router.plugin';

function matchRoute(pattern: string, pathname: string): Record<string, string> | null {
  const patterns = pattern.split('/').filter(Boolean);
  const segments = pathname.split('/').filter(Boolean);
  const params: Record<string, string> = {};

  for (let i = 0; i < patterns.length; i++) {
    const pattern = patterns[i]!;

    if (pattern.endsWith('*')) {
      const key = pattern.slice(1, -1);
      params[key] = segments.slice(i).join('/');
      return params;
    }

    const segment = segments[i];
    if (segment === undefined) return null;

    if (pattern.startsWith(':'))
      params[pattern.slice(1)] = decodeURIComponent(segment);
    else if (pattern !== segment) return null;
  }

  return patterns.length === segments.length ? params : null;
}

export async function renderPageToHtml(
  root: string, pathname: string,
  template: string
): Promise<string> {
  try {
    const appDir = join(root, 'app');
    if (!existsSync(appDir)) return template;

    const path = pathname.split('?')[0] || '/';
    let index: string | null = null;
    let param: Record<string, string> = {};

    for await (const file of new Bun.Glob('**/page.{ts,tsx}')
      .scan({ cwd: appDir, onlyFiles: true })
    ) {
      const segments = file.replace(/\\/g, '/').split('/');
      if (segments.slice(0, -1).some(s => s.startsWith('_'))) continue;

      const route = fileToRoute(file);
      const params = matchRoute(route, path);

      if (params) {
        index = file;
        param = params;
        break;
      }
    }

    if (!index) return template;

    const mod = await import(join(appDir, index));
    const Page = mod.default;
    if (!Page) return template;

    const data = typeof mod.load === 'function'
      ? await mod.load({ params: param, pathname: path })
      : undefined;

    let tree: any = h(Page, { params: param, data });
    const layouts = new Map<string, string>();

    for await (const file of new Bun.Glob('**/layout.{ts,tsx}')
      .scan({ cwd: appDir, onlyFiles: true })
    ) {
      const segments = file.replace(/\\/g, '/').split('/');
      if (segments.slice(0, -1).some(s => s.startsWith('_'))) continue;
      layouts.set(fileToRoute(file), file);
    }

    const parts = path.split('/').filter(Boolean);
    const chain: string[] = [];
    if (layouts.has('/')) chain.push('/');

    let subpath = '';
    for (const part of parts) {
      subpath += '/' + part;
      if (layouts.has(subpath)) chain.push(subpath);
    }

    for (let i = chain.length - 1; i >= 0; i--) {
      const layout = layouts.get(chain[i]!);
      if (!layout) continue;

      const mod = await import(join(appDir, layout));
      const Layout = mod.default;

      if (Layout) tree = h(Layout, null, tree);
    }

    const ssr = renderToString(tree);
    let result = template.replace('<div id="root"></div>', `<div id="root">${ssr}</div>`);

    if (data !== undefined) {
      const json = JSON.stringify({ pathname: path, params: param, data }).replace(/</g, '\\u003c');
      result = result.replace('</body>', `<script id="__DATA__" type="application/json">${json}</script></body>`);
    }

    return result;
  } catch {
    return template;
  }
}

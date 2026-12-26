/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import type { BunPlugin } from 'bun';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { transform } from 'lightningcss';
import MagicString from 'magic-string';
import { createGenerator } from '@unocss/core';
import { projectRoot } from '../libs/paths';

async function getConfig() {
  for (const dir of [process.cwd(), projectRoot()]) {
    if (!existsSync(join(dir, 'uno.config.ts'))) continue;

    try {
      const mod = await import(join(dir, 'uno.config.ts'));
      return mod.default || mod; // module defaults
    } catch { continue; }
  }

  return {};
}

const root = projectRoot();
const config = await getConfig();
const generator = await createGenerator(config);

export async function applyTransformers(code: string, id: string) {
  const transformers = generator.config.transformers ?? [];
  if (!transformers.length) return code;

  let result = code;

  for (const enforce of ['pre', 'default', 'post'] as const) {
    for (const transformer of transformers) {
      if ((transformer.enforce ?? 'default') !== enforce) continue;
      if (transformer.idFilter && !transformer.idFilter(id)) continue;

      const filter = (transformer as {
        codeFilter?: (code: string, id: string) => boolean
      }).codeFilter;

      if (filter && !filter(result, id)) continue;

      const e = new MagicString(result);
      await transformer.transform(e, id, { uno: generator } as never);
      if (e.hasChanged()) result = e.toString();
    }
  }

  return result;
}

async function compile(): Promise<{
  css: string; files: string[]
}> {
  const globs = [
    new Bun.Glob('app/**/*.{html,tsx,jsx,js,ts}'),
    new Bun.Glob('public/components/**/*.{html,tsx,jsx,js,ts}')
  ];

  let sources = '';
  const files: string[] = [];

  for (const glob of globs) {
    for await (const file of glob.scan({ cwd: root })) {
      const path = join(root, file); files.push(path);
      const code = await Bun.file(path).text();
      sources += await applyTransformers(code, path) + '\n';
    }
  }

  const { css } = await generator.generate(sources);
  return { css: css || '', files };
}

function minify(str: string) { return str
  .split('\n').map(line => line.trim())
  .filter(Boolean).join('')
}

export const plugin: BunPlugin = {
  name: 'bun-plugin-unocss', async setup(build) {
    const isDev = !build.config?.minify;

    build.onResolve({ filter: /^virtual:uno\.css/ }, (args) => {
      return { path: args.path, namespace: 'unocss' };
    });

    build.onLoad({ filter: /.*/, namespace: 'unocss' }, async () => {
      const { css, files } = await compile();
      const styles = transform({
        filename: 'virtual:uno.css', minify: !isDev,
        code: new Uint8Array(Buffer.from(css)),
      })?.code?.toString() || '';

      return {
        watchFiles: isDev
          ? files : undefined,
        contents: minify(`
if (typeof document !== 'undefined') {
  const css = ${JSON.stringify(styles)};

  if (document.adoptedStyleSheets) {
    let sheet = window.__unocss;

    if (!sheet) {
      sheet = new CSSStyleSheet(); window.__unocss = sheet;
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }

    if (sheet.__css !== css) {
      sheet.replaceSync(css);
      sheet.__css = css;
    }
  } else {
    let style = document.getElementById('unocss');

    if (!style) {
      style = document.createElement('style');
      style.id = 'unocss'; document.head.appendChild(style);
    }

    if (style.textContent !== css) {
      style.textContent = css;
    }
  }
}
      `.trim()), loader: 'js' };
    });

    isDev && build.onLoad({ filter: /\.(tsx|jsx)$/ }, async (args) => {
      const content = await Bun.file(args.path).text();
      const transformed = await applyTransformers(content, args.path);
      const nocache = `\nimport "virtual:uno.css";`;

      return {
        contents: transformed + nocache, loader: args.path
          .endsWith('.tsx') ? 'tsx' : 'jsx' // no-cache
      };
    });
  }
}

export default plugin;
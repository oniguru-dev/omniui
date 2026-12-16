/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import type { BunPlugin } from 'bun';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { transform } from 'lightningcss';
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
      sources += await Bun.file(path).text() + '\n';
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
      const nocache = `\nimport "virtual:uno.css";`;

      return {
        contents: content + nocache, loader: args.path
          .endsWith('.tsx') ? 'tsx' : 'jsx' // no-cache
      };
    });
  }
}

export default plugin;
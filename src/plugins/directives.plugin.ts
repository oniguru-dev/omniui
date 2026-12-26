/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import type { BunPlugin } from "bun";
import { applyTransformers } from "./unocss.plugin";
import { projectRoot } from "../libs/paths";

const USE_SERVER = "'use server'";
const USE_CLIENT = "'use client'";

// project file

const root = projectRoot().replace(/\\/g, '/');

function isProjectFile(path: string) {
  const dat = path.replace(/\\/g, '/');
  return dat.startsWith(root + '/')
  && !dat.includes('/node_modules/');
}

async function getDirective(filePath: string): Promise<'server' | 'client' | null> {
  try {
    const content = await Bun.file(filePath).text();
    const directive = content.split('\n')[0]?.trim().replace(/;$/, '') || '';

    if (directive === USE_SERVER || directive === '"use server"') return 'server';
    if (directive === USE_CLIENT || directive === '"use client"') return 'client';

    return null;
  } catch {
    return null;
  }
}

function generateProxy(path: string, exports: string[]): string {
  const relative = path.replace(/\\/g, '/')
    .replace(/^.*?\/app\//, 'app/');

  return exports.map(name => `
export async function ${name}(...args) {
  const response = await fetch('/_bun/rsc', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: '${relative}:${name}', args })
  });

  if (!response.ok) throw new Error(
    \`RSC call failed: \${response.statusText}\`
  );

  const data = await response.json();
  return data.result;
}
  `.trim()).join('\n');
}

export const plugin: BunPlugin = {
  name: "bun-plugin-directives", async setup(build) {
    build.onLoad({ filter: /\.(ts|tsx)$/, namespace: "file" }, async (args) => {
      const directive = await getDirective(args.path);

      const content = await Bun.file(args.path).text();
      const loader = args.path.endsWith('.tsx') ? 'tsx' : 'ts';

      if (directive === 'server') {
        const exports: string[] = []; let match; let regexp;

        regexp = /export\s+(?:async\s+)?function\s+(\w+)/g;
        while ((match = regexp.exec(content)) !== null) exports.push(match[1]!);
        regexp = /export\s+const\s+(\w+)\s*=/g;
        while ((match = regexp.exec(content)) !== null) exports.push(match[1]!);

        return { contents: generateProxy(args.path, exports), loader: "js" };
      }

      const transformed = isProjectFile(args.path)
        ? await applyTransformers(content, args.path)
        : content;
      return { contents: transformed, loader };
    });
  }
};

export default plugin;
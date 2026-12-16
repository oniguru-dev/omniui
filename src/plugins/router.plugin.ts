/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import type { BunPlugin } from "bun";
import { Glob } from "bun";
import { join } from "path";
import { getConfig } from "../libs/config";
import { projectRoot } from "../libs/paths";

export function fileToRoute(file: string, strictCase = false): string {
  let route = "/" + file.replace(/\\/g, "/");
  if (!strictCase) route = route.toLowerCase();

  route = route.replace(/\/?(page|layout|_static\/[^/]+)\.(ts|tsx)$/i, "");
  // Route groups like /(auth)/login -> /login
  route = route.replace(/\/\([^)]+\)/g, "");
  if (route === "") route = "/";

  // Catch-all [...slug] -> :slug* and dynamic [slug] -> :slug
  route = route.replace(/\[\.\.\.([^\]]+)\]/g, (_match, param) => `:${param}*`);
  route = route.replace(/\[([^\]]+)\]/g, (_match, param) => `:${param}`);
  return route;
}

function getPriority(route: string): number {
  if (route.includes("*")) return 2;
  if (route.includes(":")) return 1;
  return 0;
}

export const plugin: BunPlugin = {
  name: "virtual-routes", async setup(build) {
    build.onResolve({ filter: /^virtual:routes$/ }, (args) => {
      return { path: args.path, namespace: "virtual-routes" };
    });

    build.onLoad({ filter: /.*/, namespace: "virtual-routes" }, async () => {
      const root = projectRoot(); const config = getConfig(root);
      const strictCase = config.routing?.strictCase ?? false;

      const pageGlob = new Glob("**/page.{ts,tsx}");
      const layoutGlob = new Glob("**/layout.{ts,tsx}");
      const pageEntries: Array<{ route: string; path: string }> = [];
      const layoutEntries: Array<{ route: string; path: string }> = [];

      // Scan page files
      for await (const file of pageGlob.scan({
        cwd: join(root, "app"), onlyFiles: true
      })) {
        const segments = file.replace(/\\/g, '/').split('/');
        if (segments.slice(0, -1).some(s => s.startsWith('_'))) continue;

        const route = fileToRoute(file, strictCase);
        const path = join(root, "app", file).replace(/\\/g, "/");
        pageEntries.push({ route, path });
      }

      pageEntries.sort((a, b) => getPriority(a.route) - getPriority(b.route) || b.route.length - a.route.length);
      const imports = pageEntries.map(({ route, path }) => ` "${route}": () => import("${path}")`);

      // Scan layout files
      for await (const file of layoutGlob.scan({
        cwd: join(root, "app"), onlyFiles: true
      })) {
        const segments = file.replace(/\\/g, '/').split('/');
        if (segments.slice(0, -1).some(s => s.startsWith('_'))) continue;

        const route = fileToRoute(file, strictCase);
        const path = join(root, "app", file).replace(/\\/g, "/");
        layoutEntries.push({ route, path });
      }

      const layouts = layoutEntries.map(
        ({ route, path }) =>
        ` "${route}": () => import("${path}")`
      );

      const statics: string[] = [];

      for await (const file of new Glob("**/_static/*.{ts,tsx}")
        .scan({ cwd: join(root, "app"), onlyFiles: true })
      ) {
        const route = fileToRoute(file, strictCase);
        const path = join(root, "app", file).replace(/\\/g, "/");
        statics.push(` "${route}": () => import("${path}")`);
      }

      const func = strictCase ? `
export function route(path) {
  return path;
}` : `
export function route(path) {
  return path.toLowerCase();
}`;

      const contents = `
export const pages = {
${imports.join(",\n")}
};

export const layouts = {
${layouts.join(",\n")}
};

export const statics = {
${statics.join(",\n")}
};${func}
      `.trim();

      return { contents, loader: "js" };
    });
  }
};

export default plugin;
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Elysia } from 'elysia';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'] as const;

export function ApiFileToRoute(file: string): string {
  let route = '/' + file.replace(/\\/g, '/');
  route = route.replace(/\/?route\.(ts|tsx|js)$/, '');
  route = route.replace(/\/\([^)]+\)/g, '');
  route = route.replace(/\[\.\.\.([^\]]+)\]/g, (_m, param) => `:${param}*`);
  route = route.replace(/\[([^\]]+)\]/g, (_m, param) => `:${param}`);
  return '/api' + (route === '/' ? '' : route);
}

export async function registerApiRoutes(
  app: Elysia<any, any, any, any, any, any, any>,
  root: string
): Promise<void> {
  const directory = join(root, 'app', 'api');
  if (!existsSync(directory)) return;

  const glob = new Bun.Glob('**/route.{ts,tsx,js}');
  for await (const file of glob.scan({ cwd: directory, onlyFiles: true })) {
    const routePath = ApiFileToRoute(file);
    const mod = await import(join(directory, file));

    for (const method of HTTP_METHODS) {
      const handler = mod[method]; if (typeof handler !== 'function') continue;
      const lower = method.toLowerCase() as Lowercase<typeof method>;
      (app as any)[lower](routePath, (ctx: any) => handler(ctx));
    }
  }
}

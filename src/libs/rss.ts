import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function newRSS(
  config: any, output: string,
  routes: Array<{ route: string; type: "static" | "dynamic" }>
): Promise<void> {
  const siteUrl = (config?.site?.url || "https://omniui.dev").replace(/\/$/, "");
  const title = config?.site?.name || "OmniUI";
  const description = config?.site?.description || "OmniUI RSS Feed";

  const items = routes.filter(
    (route) => route.type === "static"
  ).map((route) => `
  <item>
    <title>${route.route === "/" ? title : route.route}</title>
    <link>${siteUrl}${route.route}</link>
    <guid>${siteUrl}${route.route}</guid>
  </item>
  `.slice(1, -3)).join("\n");

  const xml = `
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
<channel>
  <title>${title}</title>
  <link>${siteUrl}</link>
  <description>${description}</description>
${items}
</channel>
</rss>
  `.trim();

  await writeFile(join(output, "rss.xml"), xml, "utf-8");
}

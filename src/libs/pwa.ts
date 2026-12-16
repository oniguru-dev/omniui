import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import sharp from "sharp";

export async function newPWA(config: any, output: string): Promise<void> {
  const name = config?.site?.name || "OmniUI"; const bg = "#09090b";
  const assets = join(output, "assets"); await mkdir(assets, { recursive: true });
  const candidates = ["favicon.svg", "favicon.png"].map((f) => join(output, "assets", f));
  const source = candidates.find((path) => existsSync(path)) ?? null;

  if (source) try {
    await sharp(source).resize(192, 192).png().toFile(join(assets, "icon-192.png"));
    await sharp(source).resize(512, 512).png().toFile(join(assets, "icon-512.png"));
    await sharp(source).resize(180, 180).png().toFile(join(assets, "apple-touch-icon.png"));
    const inner = await sharp(source).resize(410, 410).png().toBuffer();

    await sharp({ create: { width: 512, height: 512, channels: 4, background: bg }, })
      .composite([{ input: inner, gravity: "center" }]).png()
      .toFile(join(assets, "icon-maskable-512.png"));
  } catch {}

  const manifest = {
    name, short_name: name,
    start_url: "/", display: "standalone",
    background_color: bg, theme_color: "#8040ff",

    icons: [
      { src: "/assets/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/assets/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/assets/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };

  const serviceWorker = `const CACHE_NAME = "cache-v1";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys
    .filter((key) => key !== CACHE_NAME)
    .map((key) => caches.delete(key))))
  .then(() => self.clients.claim())
));

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET"
    || !e.request.url.startsWith("http")
  ) return;

  e.respondWith(fetch(e.request)
    .then((res) => {
      if (res.ok) {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
      }

      return res;
    })
    .catch(async () => (await caches.match(e.request))
      || new Response("Offline", { status: 503 }
    ))
  );
});
`;

  await writeFile(join(output, "manifest.webmanifest"), JSON.stringify(manifest, null, 2), "utf-8");
  await writeFile(join(output, "sw.js"), serviceWorker, "utf-8");

  // inject html

  const inject = join(output, "..", "app", "index.html");

  if (existsSync(inject)) {
    let html = await Bun.file(inject).text();

    if (existsSync(join(assets, "apple-touch-icon.png"))) html = html.replace(
      /<link\s+rel=["']apple-touch-icon["'][^>]*>/i,
      '<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />'
    );

    if (!html.includes("manifest.webmanifest")) html = html.replace("</head>",
      '  <link rel="manifest" href="/manifest.webmanifest" />\n  </head>'
    );

    await writeFile(inject, html, "utf-8");
  }
}

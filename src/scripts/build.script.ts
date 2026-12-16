/**
 * omniui — Lightweight UI Framework
 * Built with Preact & UnoCSS | @omnidev
 */

import fs from "node:fs/promises";
import { join } from "node:path";
import { red, yellow, green } from "colorette";

import sharp from "sharp";
import { optimise } from "@oxvg/napi";

import { pkgRoot, srcRoot } from '../libs/paths';
import { getConfig } from '../libs/config';
import pkg from '../../package.json';

// plugins
import { plugin as router } from '../plugins/router.plugin';
import { plugin as directives } from '../plugins/directives.plugin';
import { plugin as rsc } from '../plugins/rsc.plugin';
import { plugin as unocss } from '../plugins/unocss.plugin';

import { newSitemap } from "../libs/sitemap";
import { newRobots } from "../libs/robots";
import { newRSS } from "../libs/rss";
import { newPWA } from "../libs/pwa";
import { generateRouteTypes } from "../libs/typegen";

const cwd = process.cwd();
const PKG_DIR = pkgRoot();

const config = getConfig();

const argv = Bun.argv.slice(2);
const idx = argv.findIndex(x => x === "--ignore" || x === "-i");
const args = (idx !== -1 ? argv[idx + 1] ?? "" : "").toLowerCase();

const hasNone = (...types: string[]) => !types.some(t => args.includes(t));

const doImage   = hasNone("png", "jpeg");
const doGraph   = hasNone("webp", "svg");
const doAnimate = hasNone("gif", "apng", "avif");
const doVideo   = hasNone("video");
const doAudio   = hasNone("audio");

const BIN_DIR = join(PKG_DIR, 'bin');

async function resolveBinary(name: string): Promise<string | null> {
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = ext ? [`${name}.exe`, name] : [name];

  for (const file of candidates) {
    const path = join(BIN_DIR, file);
    try { await fs.access(path); return path; } catch {}
  }

  return Bun.which(name);
}

const missing = new Set<string>();

async function requireBinary(name: string): Promise<string | null> {
  const bin = await resolveBinary(name);
  if (!bin) { missing.add(name); return null; }
  return bin;
}

try {
  const start = Bun.nanoseconds();

  console.log("⌚ Cleaning previous builds...");
  await fs.rm(join(cwd, 'dist'), { recursive: true, force: true });

  console.log(yellow("⚡ Building frontend... [1/2]"));

  const client = await Bun.build({
    entrypoints: [join(cwd, 'app/index.html')], outdir: join(cwd, 'dist/app'),
    splitting: true, minify: { whitespace: true, syntax: true },
    target: 'browser', format: 'esm', plugins: [unocss, router, directives, rsc],

    loader: { '.wasm': 'file' }, external: [
      '/manifest.webmanifest', './manifest.webmanifest',
      '/assets/apple-touch-icon.png', './apple-touch-icon.png'
    ],
  })

  if (!client.success) {
    for (const log of client.logs) console.error(log);
    throw new Error("❌ Client-side build failed");
  }

  console.log(yellow("⚡ Building backend... [2/2]"));

  const server = await Bun.build({
    entrypoints: [join(srcRoot, 'server.ts')], outdir: join(cwd, 'dist/src'),
    minify: { whitespace: true, syntax: true }, target: 'bun', format: 'esm',
    packages: 'external', sourcemap: 'linked',

    define: { "__bundle__": "true", "__version__": JSON.stringify(pkg.version), },
  })

  if (!server.success) {
    for (const log of server.logs) console.error(log);
    throw new Error("❌ Server-side build failed");
  }

  console.log("📂 Copying static assets...");

  for await (const file of new Bun.Glob('public/**/*').scan({ cwd }))
    await Bun.write(join(cwd, `dist/${file}`), Bun.file(join(cwd, file)));

  console.log("🎴 Optimizing assets...");

  const assets = join(cwd, "dist/public/assets");
  const io = { stdout: "inherit" as const, stderr: "inherit" as const };
  const tmp = join(cwd, "dist/tmp");
  await fs.mkdir(tmp, { recursive: true });

  try {
    if (doImage) {
      for await (const file of new Bun.Glob(`${assets}/**/*.png`).scan()) {
        const buf = await sharp(file).png({ compressionLevel: 9, palette: true }).toBuffer();
        await Bun.write(file, buf);
      };

      for await (const file of new Bun.Glob(`${assets}/**/*.{jpg,jpeg}`).scan()) {
        const buf = await sharp(file).jpeg({ quality: 80, mozjpeg: true }).toBuffer();
        await Bun.write(file, buf);
      };
    }

    if (doGraph) {
      for await (const file of new Bun.Glob(`${assets}/**/*.webp`).scan()) {
        const buf = await sharp(file).webp({ quality: 80 }).toBuffer();
        await Bun.write(file, buf);
      };

      for await (const file of new Bun.Glob(`${assets}/**/*.svg`).scan()) {
        const buf = await Bun.file(file).text();
        await Bun.write(file, optimise(buf));
      };
    }

    if (doAnimate) {
      for await (const file of new Bun.Glob(`${assets}/**/*.{gif,apng}`).scan()) {
        const buf = await sharp(file, { animated: true }).gif({ effort: 7 }).toBuffer();
        await Bun.write(file, buf);
      };
    }
  } catch {}

  const ffmpeg = await requireBinary("ffmpeg");

  if (ffmpeg) {
    if (doVideo) { try {
      for await (const file of new Bun.Glob(`${assets}/**/*.{mp4,webm}`).scan()) {
        const filename = file.split(/[\\/]/).pop()!;
        const path = `${tmp}/${filename}`;

        await Bun.spawn([
          ffmpeg, "-y", "-i", file,
          "-preset", "veryfast", "-profile:v", "high", "-crf", "20",
          "-sc_threshold", "0", "-g", "240", "-keyint_min", "240",
          "-level", "4.0", "-pix_fmt", "yuv420p",
          "-movflags", "+faststart", path
        ], io).exited;

        await fs.rename(path, file);
      }
    } catch {} }

    if (doAudio) { try {
      for await (const file of new Bun.Glob(`${assets}/**/*.{mp3,wav,m4a,aac,ogg}`).scan()) {
        const filename = file.split(/[\\/]/).pop()!;
        const path = `${tmp}/${filename}`;

        await Bun.spawn([
          ffmpeg, "-y", "-i", file,
          "-b:a", "112k", "-ac", "2", "-ar", "48000",
          "-movflags", "+faststart", path
        ], io).exited;

        await fs.rename(path, file);
      }
    } catch {} }
  }

  if (missing.size > 0) {
    console.warn(`\n  ${yellow(`⚠  Binaries not found: ${[...missing].join(', ')}`)}`);
    console.log(`  Download them to ${BIN_DIR} for asset optimization.\n`);
  }

  console.log("📡 Generating SEO files...");

  const routes: Array<{
    route: string;
    type: 'static' | 'dynamic'
  }> = [];

  for await (const file of new Bun.Glob("**/page.{ts,tsx}")
    .scan({ cwd: join(cwd, "app"), onlyFiles: true })
  ) {
    if (file.includes("_")) continue;

    let route = "/" + file.replace(/\\/g, "/");
    route = route.replace(/\/?page\.(ts|tsx)$/, "");
    if (route === "") route = "/"; // root page
    route = route.replace(/\[(.*?)\]/g, ":$1");

    routes.push({ route, type:
      route.includes(":") ? "dynamic" : "static"
    });
  }

  try {
    await generateRouteTypes(cwd);
    await newSitemap(config, join(cwd, "dist/public"), routes);
    await newRobots(config, join(cwd, "dist/public"));
    await newRSS(config, join(cwd, "dist/public"), routes);
    await newPWA(config, join(cwd, "dist/public"));

    console.log(green("✔ Types and metadata files has generated"));
  } catch (err) {
    console.warn("⚠️ Types and metadata files generation failed:", err);
  }

  const elapsedMs = (Bun.nanoseconds() - start) / 1_000_000;
  process.stdout.write("\r" + " ".repeat(process.stdout.columns || 80) + "\r");
  console.log(green(`✔ Build completed in ${elapsedMs.toFixed(2)}ms`));
} catch (err) {
  console.error(red("❌ Build failed:"), err);
  process.exit(1);
}

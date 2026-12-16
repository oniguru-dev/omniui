import { describe, expect, test } from "bun:test";
import { fileToRoute } from "../src/plugins/router.plugin.ts";
import { ApiFileToRoute } from "../src/libs/api.ts";

describe("fileToRoute", () => {
  test("maps index and nested pages", () => {
    expect(fileToRoute("page.tsx")).toBe("/");
    expect(fileToRoute("docs/page.tsx")).toBe("/docs");
  });

  test("maps dynamic and catch-all segments", () => {
    expect(fileToRoute("docs/[slug]/page.tsx")).toBe("/docs/:slug");
    expect(fileToRoute("docs/[...slug]/page.tsx")).toBe("/docs/:slug*");
  });

  test("strips route groups", () => {
    expect(fileToRoute("(auth)/login/page.tsx")).toBe("/login");
  });

  test("respects strictCase", () => {
    expect(fileToRoute("Docs/Page.tsx", true)).toBe("/Docs");
  });
});

describe("ApiFileToRoute", () => {
  test("maps root and nested api routes", () => {
    expect(ApiFileToRoute("route.ts")).toBe("/api");
    expect(ApiFileToRoute("users/route.ts")).toBe("/api/users");
  });

  test("maps dynamic and catch-all api segments", () => {
    expect(ApiFileToRoute("users/[id]/route.ts")).toBe("/api/users/:id");
    expect(ApiFileToRoute("files/[...path]/route.ts")).toBe("/api/files/:path*");
  });
});

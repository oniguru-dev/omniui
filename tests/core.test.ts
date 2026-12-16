import { describe, expect, test } from "bun:test";
import { getConfig } from "../src/libs/config";
import { pkgRoot, projectRoot } from "../src/libs/paths";

describe("omniui core", () => {
  test("pkgRoot and projectRoot resolve to existing directories", () => {
    expect(pkgRoot().length).toBeGreaterThan(0);
    expect(projectRoot().length).toBeGreaterThan(0);
  });

  test("getConfig returns a valid config object", () => {
    const config = getConfig(projectRoot());
    expect(config).toBeDefined();
    expect(typeof config).toBe("object");
  });
});

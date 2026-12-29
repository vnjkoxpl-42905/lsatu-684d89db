import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// The app loads many stylesheets at once. A name shared with an older one squashed the 3D book on the
// live site, where no preview showed it, so the dashboard's class names must be its own.
it("shares no class name with another stylesheet", () => {
  const own = join("reading-center", "dashboard", "dashboard.css");
  const names = (css: string) => new Set(css.match(/\.rcd(?:-[a-z][a-z0-9-]*)?(?![\w-])/g) ?? []);
  const sheets = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".css"));
  const read = (file: string) => readFileSync(join("src", file), "utf8");
  const mine = sheets.filter((file) => file.endsWith(own));
  expect(mine).toHaveLength(1);
  expect(names(read(mine[0])).size).toBeGreaterThan(30);
  expect(read(mine[0])).not.toMatch(/\.rd(?![a-z])/);
  expect(sheets.filter((file) => file !== mine[0] && names(read(file)).size)).toEqual([]);
});

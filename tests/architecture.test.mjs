import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const ts = createRequire(
  new URL("../packages/shared/package.json", import.meta.url),
)("typescript");
const boundaries = [
  ["apps/api", ["@rent/database", "@rent/shared"]],
  ["apps/web", ["@rent/shared"]],
  ["packages/database", []],
  ["packages/shared", []],
];
for (const [workspace, allowed] of boundaries) {
  test("14F · workspace imports in " + workspace, () => {
    const source = join(root, workspace, "src");
    const files = readdirSync(source, { recursive: true }).filter((name) =>
      /\.tsx?$/.test(name),
    );
    assert.ok(files.length);
    for (const file of files) {
      const path = join(source, file);
      const { importedFiles } = ts.preProcessFile(
        readFileSync(path, "utf8"),
        true,
        true,
      );
      for (const { fileName: specifier } of importedFiles) {
        const context = workspace + "/" + file + " imports " + specifier;
        if (specifier.startsWith(".")) {
          const target = relative(source, resolve(path, "..", specifier));
          assert.ok(target !== ".." && !target.startsWith(".." + sep), context);
        }
        if (specifier.startsWith("@rent/"))
          assert.ok(allowed.includes(specifier), context);
        if (workspace !== "packages/database")
          assert.doesNotMatch(specifier, /^(@prisma\/|prisma$)/, context);
        if (workspace === "apps/web" || workspace === "packages/shared")
          assert.doesNotMatch(specifier, /^@nestjs\//, context);
        if (workspace === "packages/shared")
          assert.doesNotMatch(specifier, /^(node:|react$|next\/)/, context);
      }
    }
  });
}

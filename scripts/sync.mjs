// Windows environments may prohibit hard links, including pnpm's injected-dependency sync.
import { copyFileSync, cpSync, mkdirSync } from "node:fs";
import { basename, resolve } from "node:path";
const name = basename(process.cwd());
if (!["shared", "database"].includes(name))
  throw Error("Run from a workspace library");
const target = resolve("../../node_modules/@rent", name);
mkdirSync(target, { recursive: true });
copyFileSync("package.json", resolve(target, "package.json"));
cpSync("dist", resolve(target, "dist"), { recursive: true });

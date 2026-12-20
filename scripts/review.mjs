// Isolated local demo. Never use the caller's database or SMTP service.
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { once } from "node:events";

if (process.env.NODE_ENV === "production")
  throw Error("Local development only");
const pg =
  process.env.REVIEW_PG_BIN ??
  (process.platform === "win32" ? "C:/Program Files/PostgreSQL/16/bin" : "");
const sample = process.argv.includes("--sample");
const root = resolve(sample ? ".local/sample" : ".local/review");
const databasePort = sample ? 55877 : 55875;
const data = join(root, "data");
const pw = join(root, "password");
const signal = join(root, "stop");
if (process.argv.includes("--stop")) {
  if (existsSync(root)) writeFileSync(signal, "stop");
  process.exit(0);
}
const pgctl = join(pg, "pg_ctl");
const opts = { stdio: "inherit", windowsHide: true };
for (const file of ["apps/api/dist/main.js", "apps/web/.next/BUILD_ID"]) {
  if (!existsSync(file)) throw Error("Build required: pnpm build:local");
}
for (const port of [databasePort, 1025, 8025, 3000, 3001]) {
  const s = createServer().listen(port, "127.0.0.1");
  await once(s, "listening");
  await new Promise((done) => s.close(done));
}
mkdirSync(root, { recursive: true, mode: 0o700 });
rmSync(signal, { force: true });
if (!existsSync(pw))
  writeFileSync(pw, randomBytes(32).toString("hex"), {
    mode: 0o600,
    flag: "wx",
  });
if (!existsSync(join(data, "PG_VERSION"))) {
  execFileSync(
    join(pg, "initdb"),
    [
      "-D",
      data,
      "-U",
      "review",
      "--auth=scram-sha-256",
      "--pwfile=" + pw,
      "--locale=C",
      "-E",
      "UTF8",
    ],
    opts,
  );
}
const url =
  "postgresql://review:" +
  readFileSync(pw, "utf8").trim() +
  "@127.0.0.1:" +
  databasePort +
  "/postgres";
const env = {
  ...process.env,
  DATABASE_URL: url,
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  SMTP_USER: "",
  SMTP_SECURE: "false",
  MAIL_FROM: "noreply@rental.test",
  WEB_ORIGIN: "http://localhost:3000",
  PRIVATE_MEDIA_DIR: join(root, "media"),
  API_ORIGIN: "http://localhost:3001",
  PORT: "3001",
  NODE_ENV: "development",
};
const children = [];
let started = false;
function stop() {
  for (const child of children) if (child.exitCode === null) child.kill();
  if (started) {
    started = false;
    execFileSync(pgctl, ["-D", data, "-m", "fast", "-w", "stop"], opts);
  }
}
function launch(args, cwd, environment) {
  const child = spawn(process.execPath, args, {
    ...opts,
    cwd,
    env: environment,
  });
  children.push(child);
  child.once("exit", () => {
    if (started) {
      stop();
      process.exitCode = 1;
    }
  });
}
try {
  execFileSync(
    pgctl,
    [
      "-D",
      data,
      "-l",
      join(root, "postgres.log"),
      "-o",
      "-h 127.0.0.1 -p " + databasePort,
      "-w",
      "start",
    ],
    opts,
  );
  started = true;
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  process.once("exit", stop);
  setInterval(() => {
    if (started && existsSync(signal)) stop();
  }, 500).unref();
  execFileSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "deploy",
      "--schema",
      "packages/database/prisma/schema.prisma",
    ],
    { ...opts, env },
  );
  if (sample)
    execFileSync(process.execPath, ["scripts/seed-sample.mjs"], {
      ...opts,
      env,
    });
  launch(["apps/api/scripts/inbox.mjs"], ".", env);
  launch(["apps/api/dist/main.js"], ".", env);
  launch(
    [
      "../../node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "3000",
    ],
    "apps/web",
    { ...process.env, NODE_ENV: "production" },
  );
  console.log(
    "http://localhost:3000/login | http://127.0.0.1:8025 | Ctrl+C to stop",
  );
} catch (e) {
  stop();
  throw e;
}

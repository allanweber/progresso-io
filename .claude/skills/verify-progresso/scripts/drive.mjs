#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../../..");
const require = createRequire(join(repoRoot, "package.json"));
const { chromium, expect: baseExpect } = require("@playwright/test");
const expect = baseExpect.configure({ timeout: 30000 });

const args = process.argv.slice(2);
const journeyArg = args.find((a) => !a.startsWith("--"));
const viewportArg = (args.find((a) => a.startsWith("--viewport=")) ?? "--viewport=both").split("=")[1];
const headed = args.includes("--headed");
if (!journeyArg) {
  console.error("usage: drive.mjs <journey.mjs> [--viewport=desktop|mobile|both] [--headed]");
  process.exit(2);
}

const verifyHome = process.env.PROGRESSO_VERIFY_HOME ?? join(homedir(), ".local/state/progresso-verify");
const runDir = existsSync(join(verifyHome, "current")) ? resolve(verifyHome, "current") : null;
if (!runDir) {
  console.error("verify-progresso: no current run. Start one with launch.sh.");
  process.exit(2);
}
const runEnv = Object.fromEntries(
  readFileSync(join(runDir, "run.env"), "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);
const appUrl = runEnv.APP_URL;

const SEED = {
  coach: { email: "coach@progresso.io", landing: /\/coach$/ },
  aluno: { email: "aluno@progresso.io", landing: /\/student$/ },
  admin: { email: "admin@progresso.io", landing: /\/admin$/ },
};
const PASSWORD = "progresso123";
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};

function findChromium() {
  if (existsSync("/opt/pw-browsers/chromium")) return "/opt/pw-browsers/chromium";
  return undefined;
}

const journeyPath = resolve(process.cwd(), journeyArg);
const journeyName = basename(journeyPath).replace(/\.m?js$/, "");
const journeyDir = join(runEnv.EVIDENCE_DIR, journeyName);
mkdirSync(journeyDir, { recursive: true });
const logFile = join(journeyDir, "journey.log");
const log = (line) => {
  const stamped = `${new Date().toISOString()} ${line}`;
  console.log(stamped);
  appendFileSync(logFile, stamped + "\n");
};

async function outbox(to) {
  const res = await fetch(`${appUrl}/api/test/outbox`);
  const { messages } = await res.json();
  if (!to) return messages;
  return messages.filter((m) => {
    if (to.includes("@") || m.to.includes("@")) return m.to.toLowerCase() === to.toLowerCase();
    const a = m.to.replace(/\D/g, "");
    const w = to.replace(/\D/g, "");
    return a && w && (a.endsWith(w) || w.endsWith(a));
  });
}

async function waitForMessage(to, kind, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = (await outbox(to)).find((m) => m.kind === kind);
    if (found) return found;
    if (Date.now() > deadline) {
      const kinds = (await outbox(to)).map((m) => m.kind);
      throw new Error(`no "${kind}" message to ${to} after ${timeoutMs} ms (kinds seen: ${JSON.stringify(kinds)})`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

function sql(query) {
  const res = spawnSync(join(here, "sql.sh"), [query], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sql.sh failed: ${res.stderr}`);
  return res.stdout;
}

const { default: journey } = await import(pathToFileURL(journeyPath).href);
const browser = await chromium.launch({ headless: !headed, executablePath: findChromium() });
const viewports = viewportArg === "both" ? ["desktop", "mobile"] : [viewportArg];
let failed = false;

for (const vp of viewports) {
  const vpDir = join(journeyDir, vp);
  mkdirSync(vpDir, { recursive: true });
  const contexts = [];
  let shotIndex = 0;

  async function newPage() {
    const context = await browser.newContext({ baseURL: appUrl, locale: "pt-BR", ...VIEWPORTS[vp] });
    await context.addInitScript(() => localStorage.setItem("progresso-cookie-consent", "accepted"));
    contexts.push(context);
    return context.newPage();
  }

  async function as(role) {
    const page = await newPage();
    if (!role) return page;
    const seed = SEED[role];
    if (!seed) throw new Error(`unknown role ${role}; use coach, aluno, admin, or null`);
    await page.goto("/login");
    await page.getByLabel("E-mail").fill(seed.email);
    await page.getByLabel("Senha").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL(seed.landing, { timeout: 60000 });
    return page;
  }

  async function shot(page, name) {
    shotIndex += 1;
    const file = `${String(shotIndex).padStart(2, "0")}-${name}`;
    await page.screenshot({ path: join(vpDir, `${file}.png`), fullPage: true });
    const aria = await page.locator("body").ariaSnapshot();
    writeFileSync(join(vpDir, `${file}.aria.txt`), `url: ${page.url()}\n${aria}\n`);
    log(`[${vp}] evidence ${vp}/${file}.png + .aria.txt (${page.url()})`);
  }

  let current;
  async function step(name, fn) {
    current = name;
    log(`[${vp}] STEP ${name}`);
    await fn();
    log(`[${vp}] PASS ${name}`);
  }

  log(`[${vp}] START ${journeyName} run=${runEnv.RUN_ID} head=${runEnv.GIT_HEAD} url=${appUrl}`);
  try {
    await journey({ as, newPage, step, shot, expect, outbox, waitForMessage, sql, log: (m) => log(`[${vp}] ${m}`), viewport: vp, appUrl, unique: `${Date.now()}${Math.floor(Math.random() * 1e4)}` });
    log(`[${vp}] JOURNEY PASS ${journeyName}`);
  } catch (err) {
    failed = true;
    log(`[${vp}] FAIL ${current ?? "(before first step)"}: ${err.message.split("\n")[0]}`);
    appendFileSync(logFile, String(err.stack ?? err) + "\n");
    for (const ctx of contexts) {
      for (const [i, p] of ctx.pages().entries()) {
        await p.screenshot({ path: join(vpDir, `FAIL-page${i}.png`), fullPage: true }).catch(() => {});
      }
    }
  } finally {
    for (const ctx of contexts) await ctx.close();
  }
}

await browser.close();
log(`${failed ? "RESULT FAIL" : "RESULT PASS"} ${journeyName}; evidence in ${journeyDir}`);
process.exit(failed ? 1 : 0);

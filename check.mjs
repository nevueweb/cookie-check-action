#!/usr/bin/env node
// Opens pages in Chrome, clicks nothing, and counts the cookies they set.
//   node check.mjs https://example.com --max 0 --ignore "session_*,csrf" --wait 8
import { appendFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { getDomain } from "tldts";

function settings(args, env) {
  const urls = [];
  const s = { max: env.CHECK_MAX ?? "0", ignore: env.CHECK_IGNORE ?? "", wait: env.CHECK_WAIT ?? "8" };
  for (let i = 0; i < args.length; i++) {
    const name = /^--(max|ignore|wait)$/.exec(args[i])?.[1];
    if (name) s[name] = args[++i] ?? "";
    else urls.push(args[i]);
  }
  const all = (urls.length ? urls : (env.CHECK_URL ?? "").split("\n")).map((u) => u.trim()).filter(Boolean);
  if (!all.length) throw new Error("Give the address of a page.");
  for (const u of all) if (!/^https?:\/\//i.test(u) || !URL.canParse(u)) throw new Error(`Not a web address: ${u}`);
  const whole = (what, value, most) => {
    if (!/^\d+$/.test(String(value).trim()) || Number(value) > most) throw new Error(`${what} must be a whole number from 0 to ${most}.`);
    return Number(value);
  };
  return { urls: all, max: whole("max-cookies", s.max, 100_000), wait: whole("wait", s.wait, 60), ignore: s.ignore.split(",").map((n) => n.trim()).filter(Boolean) };
}

const isIgnored = (name, list) => list.some((n) => (n.endsWith("*") ? name.startsWith(n.slice(0, -1)) : name === n));
const lasts = (c) => {
  if (c.expires < 0) return "until the browser closes";
  const days = Math.round((c.expires - Date.now() / 1000) / 86400);
  return days < 1 ? "less than a day" : days === 1 ? "1 day" : `${days} days`;
};
const cell = (t) => String(t).replace(/[|\\`<>\r\n]/g, (x) => (/[\r\n]/.test(x) ? " " : `&#${x.charCodeAt(0)};`));

async function look(browser, url, wait, ignore) {
  const context = await browser.newContext(); // a visitor who has never been here
  try {
    const page = await context.newPage();
    const answer = await page.goto(url, { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(wait * 1000);
    const home = getDomain(page.url()) ?? new URL(page.url()).hostname;
    const cookies = (await context.cookies()).map((c) => {
      const domain = c.domain.replace(/^\./, "");
      return { name: c.name, domain, other_site: (getDomain(domain) ?? domain) !== home, lasts: lasts(c), ignored: isIgnored(c.name, ignore) };
    });
    return { url, final_url: page.url(), status: answer?.status() ?? null, counted: cookies.filter((c) => !c.ignored).length, cookies };
  } finally {
    await context.close();
  }
}

function summary(pages, max) {
  const lines = ["## Cookies before you click", ""];
  for (const p of pages) {
    lines.push(`### ${cell(p.url)}`, "", p.error ? `Could not be checked: ${cell(p.error)}` : `**${p.counted}** ${p.counted === 1 ? "cookie" : "cookies"} before anybody clicked, ${max} allowed.`, "");
    if (p.status >= 400) lines.push(`The page answered ${p.status}, so this may not be what a visitor sees.`, "");
    if (p.cookies?.length) lines.push("| Cookie | Set for | Lasts | |", "|---|---|---|---|", ...p.cookies.map((c) => `| ${cell(c.name)} | ${cell(c.domain)}${c.other_site ? " (another site)" : ""} | ${c.lasts} | ${c.ignored ? "ignored" : ""} |`), "");
  }
  return lines.join("\n");
}

async function main() {
  const { urls, max, wait, ignore } = settings(process.argv.slice(2), process.env);
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
  const pages = [];
  try {
    for (const url of urls) {
      try {
        pages.push(await look(browser, url, wait, ignore));
      } catch (e) {
        pages.push({ url, error: String(e.message).split("\n")[0] });
      }
    }
  } finally {
    await browser.close();
  }
  for (const p of pages) {
    console.log(p.error ? `${p.url}: could not be checked (${p.error})` : `${p.url}: ${p.counted} ${p.counted === 1 ? "cookie" : "cookies"}, ${max} allowed${p.status >= 400 ? ` (the page answered ${p.status})` : ""}`);
    for (const c of p.cookies ?? []) console.log(`  ${c.name}  ${c.domain}${c.other_site ? " (another site)" : ""}  ${c.lasts}${c.ignored ? "  ignored" : ""}`);
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(pages, max) + "\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `cookies=${Math.max(0, ...pages.map((p) => p.counted ?? 0))}\nreport=${JSON.stringify(pages)}\n`);
  // A page that could not be opened is not a page without cookies.
  const bad = pages.filter((p) => p.error || p.status >= 400 || p.counted > max);
  if (bad.length) {
    console.error(`Failed: ${bad.map((p) => p.url).join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 2;
});

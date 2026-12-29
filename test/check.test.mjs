import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

let server, base;
before(async () => {
  server = createServer((req, res) => {
    if (req.url === "/none") return res.setHeader("content-type", "text/html").end("<h1>No cookies</h1>");
    if (req.url === "/refused") return res.writeHead(403, { "content-type": "text/html" }).end("No");
    if (req.url === "/two") {
      res.setHeader("content-type", "text/html").setHeader("set-cookie", "from_header=1; Max-Age=864000");
      // The second comes late and from a script, as those of most trackers do. The third waits for a click.
      return res.end(`<button onclick="document.cookie='after_click=1'">Accept</button><script>setTimeout(() => { document.cookie = "from|script=1"; }, 300)</script>`);
    }
    res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const run = (args, env = {}) =>
  new Promise((done) => {
    const dir = mkdtempSync(join(tmpdir(), "cookie-check-"));
    const files = { GITHUB_OUTPUT: join(dir, "out"), GITHUB_STEP_SUMMARY: join(dir, "sum") };
    for (const f of Object.values(files)) writeFileSync(f, "");
    execFile(process.execPath, [new URL("../check.mjs", import.meta.url).pathname, ...args], { env: { ...process.env, ...files, ...env } }, (e, stdout, stderr) =>
      done({ code: e?.code ?? 0, stdout, stderr, out: readFileSync(files.GITHUB_OUTPUT, "utf8"), sum: readFileSync(files.GITHUB_STEP_SUMMARY, "utf8") }));
  });

test("a page without cookies passes", async () => {
  const r = await run([`${base}/none`, "--wait", "1"]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.out, /^cookies=0$/m);
});
test("cookies from the answer and from a late script count, one behind a click does not", async () => {
  const r = await run([], { CHECK_URL: `${base}/two\n`, CHECK_WAIT: "1", CHECK_MAX: "1" });
  assert.equal(r.code, 1);
  assert.match(r.out, /^cookies=2$/m);
  assert.match(r.sum, /from_header/);
  assert.match(r.sum, /10 days/);
  assert.match(r.sum, /from&#124;script/); // a name cannot break the table
  assert.doesNotMatch(r.sum, /after_click/);
});
test("the same page passes with as many as it sets, or with one ignored", async () => {
  const [enough, ignored] = await Promise.all([run([`${base}/two`, "--wait", "1", "--max", "2"]), run([`${base}/two`, "--wait", "1", "--max", "1", "--ignore", "from_*"])]);
  assert.equal(enough.code, 0);
  assert.equal(ignored.code, 0);
  assert.match(ignored.out, /^cookies=1$/m);
});
test("a page that refuses or cannot be opened fails instead of counting as zero", async () => {
  const [refused, gone] = await Promise.all([run([`${base}/refused`, "--wait", "0"]), run(["http://127.0.0.1:1/", "--wait", "0"])]);
  assert.equal(refused.code, 1);
  assert.equal(gone.code, 1);
  assert.match(gone.sum, /Could not be checked/);
});
test("wrong settings are refused", async () => {
  for (const args of [[], ["example.com"], [`${base}/none`, "--max", "-1"], [`${base}/none`, "--wait", "600"]]) assert.equal((await run(args, { CHECK_URL: "" })).code, 2, args.join(" "));
});

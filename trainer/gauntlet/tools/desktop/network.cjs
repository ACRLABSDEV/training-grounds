const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");

const home = "trainer://local/index.html";
const headers = {
  "Content-Security-Policy": [
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; connect-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  ],
  "X-DNS-Prefetch-Control": ["off"],
  "Referrer-Policy": ["no-referrer"],
};

function policy(dist, files) {
  const local = new Set();
  const disk = new Set();
  for (const file of files) {
    assert.match(file, /^(?:(?:assets|engine|profile)\/)?[A-Za-z0-9][A-Za-z0-9_.-]*$/);
    const url = new URL(file, home).href;
    local.add(url);
    disk.add(pathToFileURL(path.join(dist, file)).href);
  }
  assert.ok(local.has(home));
  const classify = ({ url, method, resourceType }) => {
    if (method !== "GET" || resourceType === "subFrame" || resourceType === "webSocket") return null;
    if (resourceType === "mainFrame" && url !== home) return null;
    if (local.has(url)) return "trainer";
    if (disk.has(url)) return "file";
    if (/^blob:trainer:\/\/local\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(url)
        && ["image", "xhr", "other"].includes(resourceType)) return "imageBlob";
    return null;
  };
  return { classify, index: new Set([home, pathToFileURL(path.join(dist, "index.html")).href]) };
}

function verify(dist, files) {
  const { classify } = policy(dist, files);
  const get = (url, resourceType = "xhr", method = "GET") => classify({ url, resourceType, method });
  for (const file of files) {
    assert.equal(get(new URL(file, home).href), "trainer");
    assert.equal(get(pathToFileURL(path.join(dist, file)).href), "file");
  }
  assert.equal(get(home, "mainFrame"), "trainer");
  const blob = "blob:trainer://local/12345678-1234-1234-1234-123456789abc";
  assert.equal(get(blob, "image"), "imageBlob");
  const denied = [
    ["https://example.invalid/"], ["http://127.0.0.1/"], ["ws://localhost/"], ["wss://example.invalid/"],
    ["ftp://localhost/"], ["custom:run"], ["data:text/html,test"], ["about:blank"],
    ["trainer://elsewhere/index.html"], ["trainer://other@local/index.html"], ["trainer://local/index.html?other"],
    ["trainer://local/not-in-receipt"], ["trainer://local/../index.html"], ["trainer://local/index.html", "subFrame"],
    ["trainer://local/index.html", "webSocket"], [home, "xhr", "POST"], [home, "xhr", "PUT"],
    ["file:///index.html"], [pathToFileURL(path.join(dist, "..", "package.json")).href],
    [pathToFileURL(path.join(dist, "index.html")).href, "mainFrame"],
    ["trainer://local/assets/manifest.json", "mainFrame"], [blob, "script"], [blob.replace("local", "other")],
  ];
  for (const args of denied) assert.equal(get(...args), null);
  return { matched: files.length * 2 + 2, rejected: denied.length };
}

module.exports = { home, headers, policy, verify };

if (require.main === module) {
  const fs = require("node:fs");
  const meta = JSON.parse(fs.readFileSync("verified.json"));
  assert.equal(process.versions.electron, undefined);
  console.log(JSON.stringify(verify(path.resolve("app/dist"), meta.inventory)));
}

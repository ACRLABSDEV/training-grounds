import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

const dir = "gauntlet/rounds/r5/sound/";
const html = readFileSync(dir + "Listen.html", "utf8");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const source = JSON.parse(readFileSync(dir + "hearing/source.json", "utf8"));
const steps = readFileSync(dir + "hearing/audit.steps.json");
const proof = html.match(/data:application\/json;base64,([^"]+)"/)[1];
assert.equal(digest(Buffer.from(proof, "base64")), digest(steps));
assert(!/localStorage|indexedDB|sessionStorage|navigator|document\.cookie|fetch\(|mediaDevices|XMLHttpRequest|https?:\/\//.test(html));
const table = new Map(source.entries.map((e) => [e.sha256, e]));
const embedded = [...html.matchAll(/data:audio\/wav;base64,([^"]+)"/g)];
assert.equal(embedded.length, 21);
for (const [i, row] of embedded.entries()) {
  const bytes = Buffer.from(row[1], "base64");
  assert.equal(digest(bytes), source.entries[i].sha256);
  assert.equal(bytes.readUInt32LE(24), 48000);
  assert.equal(bytes.readUInt16LE(22), 2);
}
const levels = readFileSync(dir + "hearing/levels.log", "utf8");
const values = [...levels.matchAll(/ebur128@(\w+).*?Summary:[\s\S]*?I:\s+(-?\d+\.\d) LUFS[\s\S]*?Peak:\s+(-?\d+\.\d) dBFS/g)];
assert.deepEqual(values.map((row) => row[1]).sort(), source.entries.map((row) => row.code).sort());
assert(values.every((row) => Number(row[2]) === source.target && Number(row[3]) < -6));

function node() {
  return {
    hidden: false, children: [], disabled: false, src: "", volume: 1, value: "",
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    focus() {},
    pause() {},
    async play() { assert(this.src.startsWith("data:audio/wav;base64,")); },
    click() { if (!this.disabled) this.onclick(); },
  };
}
const ids = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map((row) => [row[1], node()]));
let keyDown;
const document = {
  getElementById: (id) => ids[id],
  createElement: node,
  addEventListener: (type, cb) => { if (type === "keydown") keyDown = cb; },
};
const script = html.slice(html.indexOf("<script>") + 8, html.indexOf("</script>"));
vm.runInNewContext(script, { document }, { timeout: 5000 });
const key = (key) => keyDown({ code: key === " " ? "Space" : "", key, preventDefault() {} });
const ended = () => ids.sound.onended();
const start = () => {
  assert.equal(ids.sound.volume, 0.2);
  assert(ids.begin.disabled && ids.result.hidden && ids.question.hidden);
  ids.reference.click();
  assert(ids.begin.disabled && !ids.stop.disabled);
  ended();
  ids.begin.click();
  assert(!ids.question.hidden && ids.result.hidden);
};
start();
let visits = 0;
function answerAll(count, choose) {
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    assert.equal(ids.number.textContent, (i + 1) + " of 10");
    key("1");
    assert.equal(ids.number.textContent, (i + 1) + " of 10");
    if (i % 2 === 0) key(" ");
    else ids.play.click();
    assert(ids.choices.children.every((b) => b.disabled));
    ended();
    assert(ids.choices.children.every((b) => !b.disabled));
    const id = digest(Buffer.from(ids.sound.src.split(",")[1], "base64"));
    const clip = table.get(id);
    assert(clip && clip.code !== "level" && !seen.has(id));
    seen.add(id);
    const index = choose(clip, i);
    if (i % 2 === 0 || index < 0) key(String(index + 1));
    else ids.choices.children[index].click();
    visits++;
  }
  assert(ids.question.hidden && !ids.result.hidden);
  assert.equal(ids.review.children.length, 10);
}
answerAll(10, (clip) => clip.answer);
assert.equal(ids.score.textContent, "10/10 fight cues");
ids.another.click();
answerAll(10, (clip, i) => i === 0 ? clip.answer ^ 1 : i === 1 ? (clip.answer + 2) % 6 : clip.answer);
assert(ids.score.textContent.endsWith("9/10 outcomes · 9/10 hands · 8/10 both"));
ids.reset.click();
start();
ids.play.click();
key("Escape");
assert(ids.stop.disabled && !ids.play.disabled);
answerAll(10, () => -1);
assert(ids.context.textContent.startsWith("10 unsure · 1 interrupted plays"));
assert.equal(ids.score.textContent, "0/10 fight cues");
console.log({ file: digest(html), embedded: embedded.length, levels: values.length, target: source.target,
  truePeak: Math.max(...values.map((v) => Number(v[3]))), simulatedChoices: visits,
  externalRequests: false, persistentResponses: false });

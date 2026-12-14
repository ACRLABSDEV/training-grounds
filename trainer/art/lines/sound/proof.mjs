import { execFileSync as run } from "node:child_process";
import { readFileSync } from "node:fs";
import { measure } from "./measure.mjs";

const [dir = ".eyes/results/sound-r4-comparison", prefix = "/tmp/sound-variants",
  output = "art/out/sound-proof.jpg"] = process.argv.slice(2);
const captures = readFileSync(dir + "/drive.out", "utf8").trim().split("\n").map(JSON.parse);
const [strike] = captures.find((r) => r.value?.[0]?.kind === "mh_hit").value;
const file = readFileSync(prefix + ".wav");
const events = JSON.parse(readFileSync(prefix + ".json"));
const note = events.find((e) => e.kind === strike.kind && e.variant === strike.variant);
const { meters: [meter] } = measure(file, [note]);
const game = "gauntlet/bar/motion/game_fight_1.mp4";
const streams = JSON.parse(run("ffprobe", ["-loglevel", "error", "-of", "json", "-show_streams", game])).streams;
if (streams.some((s) => s.codec_type === "audio")) throw Error("Update the comparison for the new audio bar");
const input = run("ffmpeg", ["-loglevel", "error", "-i", game, "-vf", "select=eq(n\\,252)",
  "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], { maxBuffer: 1e7 });
const pale = "#e7eaed", dim = "#abb7c4", gold = "#ffb565", blue = "#91dec9";
const commands = ["-size", "1600x1184", "xc:#11161d"];
function label(x, y, text, size = 19, color = pale, bold = false) {
  const font = "/System/Library/Fonts/Supplemental/Arial" + (bold ? " Bold" : "") + ".ttf";
  commands.push("-font", font, "-pointsize", String(size), "-fill", color, "-annotate", "+" + x + "+" + y, text);
}
function photo(path, crop, x, y) {
  commands.push("(", path, "-crop", crop, "+repage", ")", "-geometry", "+" + x + "+" + y, "-composite");
}
label(32, 51, "A white hit for 342", 34, pale, true);
label(1238, 48, "Play camera     /     native pixels", 21, dim);
label(32, 96, "Owner     /     game_fight_1.mp4, frame 252", 22, blue, true);
label(812, 96, "Trainer     /     main hand, first 60 Hz step", 22, gold, true);
photo("png:-", "756x430+501+366", 32, 115);
photo(dir + "/mace_0001.jpg", "756x430+490+290", 812, 115);
label(32, 586, "The recording has no audio track", 24, pale, true);
label(32, 625, "The only stream is 30 fps H.264 video. The owner is playing Arms", 21, dim);
label(32, 656, "with a two-handed weapon. There is no sound to measure here.", 21, dim);
label(32, 714, "The trainer waveform shows the same take used for the hit above.", 20, pale);
label(812, 585, "Mace  #" + note.variant + "     /     " + meter.peak.toFixed(1) + " dBFS peak     /     onset +" +
  meter.offsetMs.toFixed(2) + " ms", 22, gold, true);
const start = Math.round(48000 * note.startTime);
const lines = [];
for (let x = 0; x < 748; x++) {
  const lo = start + Math.floor(x * 16320 / 748);
  const hi = start + Math.floor((x + 1) * 16320 / 748);
  let min = 0, max = 0;
  for (let frame = lo; frame < hi; frame++) {
    for (const ch of [0, 2]) {
      const sample = file.readInt16LE(44 + 4 * frame + ch) / 32768;
      min = Math.min(min, sample);
      max = Math.max(max, sample);
    }
  }
  lines.push("line " + (x + 812) + "," + Math.round(649 - max * 380) + " " + (x + 812) + "," + Math.round(649 - min * 380));
}
commands.push("-stroke", gold, "-strokewidth", "1", "-draw", lines.join(" "), "-stroke", "none");
for (const t of [0, 100, 200, 300]) label(812 + 2.2 * t, 719, "+" + t + " ms", 17, dim);
commands.push("-stroke", "#34404d", "-draw", "line 32,747 1568,747", "-stroke", "none");
label(32, 790, "Bloodthirst     /     strike timing at 60 Hz", 27, pale, true);
const names = ["7     /     +116.7 ms     Wind-up", "8     /     +133.3 ms     Impact and number", "9     /     +150.0 ms     Decay"];
for (let i = 0; i < 3; i++) {
  const x = 32 + 520 * i;
  photo(dir + "/bt_000" + (i + 7) + ".jpg", "496x312+116+60", x, 811);
  label(x, 1158, names[i], 21, i === 1 ? gold : dim, i === 1);
}
run("magick", [...commands, "-quality", "95", output], { input });
console.log(output, { variant: note.variant, contact: strike.contactTime, start: strike.startTime, meter });

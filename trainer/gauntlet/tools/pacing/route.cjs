"use strict";

const pull = 2180;
const smoke = 14000;
const full = 180000;
const start = "Start practice";
const repeat = "Practice same seed";

function course(duration) {
  const actions = [];
  function tap(time, key, length = 67, meta = false) {
    const code = key === "Space" ? key : (/^\d$/.test(key) ? "Digit" : "Key") + key;
    for (const type of ["keyDown", "keyUp"]) {
      const send = { type, keyCode: key, modifiers: meta ? ["meta"] : [] };
      actions.push({ time: type === "keyDown" ? time : time + length, send, code, meta });
    }
  }
  function wheel(time) {
    const send = { type: "mouseWheel", x: 842, y: 421, deltaX: 0, deltaY: 120, canScroll: true };
    actions.push({ time, send, code: "Wheel", meta: false });
  }
  function burst(time, key, count) {
    for (let i = 0; i < count; i++) tap(time + i * 147, key, 66 + (i % 3) * 6);
  }
  tap(310, "1", 84, true);
  tap(708, "W", 145);
  tap(pull, "2");
  tap(pull + 381, "Q", 213);
  tap(pull + 635, "E", 143);
  burst(pull + 966, "8", 3);
  tap(pull + 1890, "3", 81, true);
  tap(pull + 2130, "X");
  tap(pull + 2350, "G");
  burst(pull + 2560, "4", 4);
  tap(pull + 2670, "A", 124);
  tap(pull + 2931, "D", 124);
  burst(pull + 4075, "5", 4);
  wheel(pull + 4860);
  tap(pull + 5090, "Space", 104);
  tap(pull + 5770, "1");
  tap(pull + 7140, "0");
  burst(pull + 7490, "8", 3);
  burst(pull + 9190, "5", 5);
  tap(pull + 9230, "E", 116);
  tap(pull + 9400, "Q", 116);
  wheel(pull + 10070);
  for (let i = 0, t = 10820; t <= duration - 1500; i++, t += 1570) {
    const key = t >= 144000 ? "7" : ["4", "5", "8", "1", "8", "5", "4", "8"][i % 8];
    burst(pull + t, key, i % 6 === 0 ? 5 : i % 3 === 0 ? 3 : 2);
    if (i % 5 === 0) wheel(pull + t + 910);
    if (i % 9 === 1) {
      tap(pull + t - 40, "Q", 115);
      tap(pull + t + 130, "E", 115);
      tap(pull + t + 690, "D", 118);
      tap(pull + t + 935, "A", 118);
    }
    if (i % 24 === 14) tap(pull + t + 780, "Space", 96);
    if (i === 35 || i === 75) tap(pull + t + 1040, "X");
  }
  return actions.sort((a, b) => a.time - b.time);
}

function route(mode) {
  if (!["smoke", "full"].includes(mode)) throw Error("mode");
  const opening = { button: start, duration: mode === "full" ? full : smoke };
  const attempts = [opening];
  if (mode === "full") attempts.push({ button: repeat, duration: full });
  return attempts.map(({ button, duration }) => ({
    button, duration, actions: course(duration),
  }));
}

function script(attempts) {
  return attempts.flatMap(({ actions }, index) => [
    ["click", "Click", false, index + 1, 0],
    ...actions.map(a => [
      a.send.type === "mouseWheel" ? "wheel" : a.send.type.toLowerCase(), a.code, a.meta, index + 1, a.time,
    ]),
  ]);
}

module.exports = { route, script, pull, full, smoke };

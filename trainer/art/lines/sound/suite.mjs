import { evaluate, run } from "./native.mjs";
import { sessionSteps, verifySession } from "./session.mjs";
import { listeningSteps, verifyListening } from "./listen.mjs";
import { recoverySteps, verifyRecovery } from "./recovery.mjs";
import { retrySteps, verifyRetry } from "./retry.mjs";

const name = process.argv[2] ?? "suite";
const sections = [{
  id: "manual",
  steps: sessionSteps("manual", 30),
  check: (key, rows) => verifySession(key, rows, "manual", 30),
}, {
  id: "listening",
  steps: listeningSteps(true),
  check: (key, rows) => verifyListening(key, rows, true),
}];
if (process.argv.includes("--retry")) sections.push({ id: "retry", steps: retrySteps, check: verifyRetry });
for (const duration of [30, 120]) {
  if (process.argv.includes("--auto" + duration)) sections.push({
    id: "auto" + duration,
    steps: sessionSteps("autopilot", duration),
    check: (key, rows) => verifySession(key, rows, "autopilot", duration),
  });
}
if (process.argv.includes("--recovery")) sections.push({ id: "recovery", steps: recoverySteps, check: verifyRecovery });
const steps = sections.flatMap(({ id, steps }) => [...steps, evaluate((endOf) => ({ endOf }), id)]);
const values = await run(name, steps, true);
const errors = [];
for (const { id, check } of sections) {
  const index = values.findIndex((row) => row?.endOf === id);
  if (index < 0) throw Error("Missing section " + id);
  const rows = values.splice(0, index);
  values.shift();
  try {
    await check(name + "-" + id, rows);
    console.log(id, "passed");
  } catch (error) {
    errors.push(error);
    console.error(id, error.message);
  }
}
if (errors.length) throw new AggregateError(errors, "Sound proof failed");

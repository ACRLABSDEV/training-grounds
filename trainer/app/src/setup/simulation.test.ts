import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Expectation, TrainerConfig } from "../../../contracts/engine";
import { createPractice } from "../controller";
import { referenceKey } from "./reference";
import { createEstimates } from "./simulation";
import { engine, profile } from "./testEngine";

const config = engine.defaultConfig("troll");
const workerResult = engine.expectation(config, 1, 42);

class WorkerProbe {
  onmessage!: (event: { data: { result: Expectation } | { error: string } }) => void;
  terminate = vi.fn();
  postMessage({ config }: { config: TrainerConfig }) {
    jobs.push({ config, worker: this });
  }
}
const jobs: { config: TrainerConfig; worker: WorkerProbe }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { baseURI: "https://localhost/" });
  vi.stubGlobal("Worker", WorkerProbe);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  jobs.length = 0;
});

it.each([true, false])("keeps one estimate during launch and retries with preview=%s", (preview) => {
  const expectation = vi.fn(() => workerResult);
  const service = createEstimates({ ...engine, expectation }, true);
  const listener = vi.fn();
  const leave = preview && service.preview(config, referenceKey(config), listener);
  const launch = structuredClone(config);
  service.prime(launch);
  if (leave) leave();
  service.prime(launch);
  vi.advanceTimersByTime(200);
  expect(jobs).toHaveLength(1);
  expect(jobs[0].config).toEqual(launch);
  jobs[0].worker.onmessage({ data: { result: workerResult } });
  expect(jobs[0].worker.terminate).toHaveBeenCalledOnce();
  expect(service.expectation(launch)).toBe(workerResult);
  service.prime(config);
  vi.advanceTimersByTime(200);
  expect(jobs).toHaveLength(1);
  expect(listener).not.toHaveBeenCalled();
  expect(expectation).not.toHaveBeenCalled();
});

it("retires outdated estimates and keeps the synchronous fallback for immediate reports", () => {
  const expectation = vi.fn(() => workerResult);
  const service = createEstimates({ ...engine, expectation }, true);
  service.prime(config);
  vi.advanceTimersByTime(200);
  const changed = { ...config, race: "human" };
  service.prime(changed);
  expect(jobs[0].worker.terminate).toHaveBeenCalledOnce();
  const listener = vi.fn();
  const leave = service.preview(changed, referenceKey(changed), listener);
  vi.advanceTimersByTime(200);
  expect(service.expectation(changed)).toBe(workerResult);
  expect(expectation).toHaveBeenCalledWith(changed, 5000, 42);
  expect(jobs[1].worker.terminate).toHaveBeenCalledOnce();
  expect(listener).toHaveBeenCalledWith({ result: workerResult });
  leave();
  expect(service.expectation(changed)).toBe(workerResult);
  expect(expectation).toHaveBeenCalledOnce();
});

it("reuses the worker result across a direct manual start, same-seed retry and fresh attempt", () => {
  const expectation = vi.fn(engine.expectation);
  const scene = { standIn: true, noGL: true, show() {}, frame() {}, zoom() {}, home() {} };
  const app = createPractice({ ...engine, expectation }, profile, false, scene, "?duration=5");
  for (const seed of [7, 7, 8]) {
    app.start("manual", seed);
    vi.advanceTimersByTime(200);
    expect(jobs).toHaveLength(1);
    const { worker, config } = jobs[0];
    expect(config).toEqual(app.config);
    if (!worker.terminate.mock.calls.length) {
      worker.onmessage({ data: { result: engine.expectation(config, 5000, 42) } });
    }
    app.pressKey("W");
    app.fastForward(1.5);
    app.releaseKey("W");
    app.fastForward(5);
    const report = app.report()!;
    expect(report.seed).toBe(seed);
    expect(report.config).toEqual(config);
    expect(report.expectation).toMatchObject({ seed: 42, iterations: 5000 });
    expect(expectation).not.toHaveBeenCalled();
  }
  app.back();
});

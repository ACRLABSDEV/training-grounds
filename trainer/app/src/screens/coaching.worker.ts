import type { Expectation, Finding, SessionReport, TrainerEngine } from "../../../contracts/engine";
import { wrap } from "../engine/wasmEngine";
import { replayChange, scriptComparison } from "../rehearsal/changes";

type Request = {
  url: string;
  report: SessionReport;
  expectation: Expectation;
  offset: number;
  samples: number;
  change?: Finding;
  stream?: boolean;
};

let engine: Promise<TrainerEngine> | undefined;

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const { url, report, expectation, offset, samples } = data;
    engine ??= import(url).then(async (wasm) => {
      await wasm.default();
      return wrap(wasm);
    });
    const trainer = await engine;
    if (data.change) {
      const id = data.change.id;
      const evidence = replayChange(trainer, report, data.change, samples, (partial) => {
        self.postMessage({ id, evidence: partial, partial: true });
      });
      self.postMessage({
        id,
        evidence: evidence ?? { repeatUnavailable: "Couldn’t verify this replay.",
          ...scriptComparison(trainer, report, data.change, samples) },
      });
      return;
    }
    const options = {
      ...expectation,
      replay: report.replay || expectation.replay,
      coachingSamples: samples,
      coachingOffset: offset,
      pressClock: report.presses.map((p) => String(p.t)),
    };
    if (data.stream && samples > 128) {
      const first = trainer.analyze(report, { ...options, coachingSamples: 64 });
      self.postMessage({ findings: first, partial: true });
      options.coachingSamples -= 64;
      options.coachingOffset += 64;
    }
    const findings = trainer.analyze(report, options);
    self.postMessage({ findings });
  } catch (cause) {
    self.postMessage({ error: String(cause) });
  }
};

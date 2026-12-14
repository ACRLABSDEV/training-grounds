import type { Expectation, SessionReport } from "../../../contracts/engine";

type Request = {
  url: string;
  report: SessionReport;
  expectation: Expectation;
  offset: number;
  samples: number;
};

let engine: Promise<{ analyze: (r: string, e: string) => string }> | undefined;

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  try {
    const { url, report, expectation, offset, samples } = data;
    engine ??= import(url).then(async (wasm) => {
      await wasm.default();
      return wasm;
    });
    const wasm = await engine;
    const options = {
      ...expectation,
      replay: report.replay ?? expectation.replay,
      coachingSamples: samples,
      coachingOffset: offset,
      pressClock: report.presses.map((p) => String(p.t)),
    };
    const findings = JSON.parse(wasm.analyze(JSON.stringify(report), JSON.stringify(options)));
    self.postMessage({ findings });
  } catch (cause) {
    self.postMessage({ error: String(cause) });
  }
};

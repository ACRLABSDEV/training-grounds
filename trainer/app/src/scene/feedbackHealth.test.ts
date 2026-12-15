import { expect, it, vi } from "vitest";
import type { SceneEvent } from "../../../contracts/scene";
import { playerHealthText } from "./feedbackHealth";

function mount() {
  const visible = new Set<HTMLElement>();
  const change = (amount: number, contactTime: number): Extract<SceneEvent, { kind: "health" }> => ({
    kind: "health",
    source: "health_change",
    actorId: "player",
    amount,
    current: 960,
    max: 1000,
    t: 0,
    contactTime,
  });
  vi.stubGlobal("document", {
    createElement: () => ({
      style: {},
      dataset: {},
      setAttribute(this: HTMLElement, name: string, value: string) {
        if (name === "aria-label") this.ariaLabel = value;
      },
      remove(this: HTMLElement) {
        visible.delete(this);
      },
    }),
  });
  const output = playerHealthText({ append: (node: HTMLElement) => visible.add(node) } as unknown as HTMLElement);
  return { visible, output, change };
}

it("keeps signed player costs and healing by their unit frame on the prepull clock", () => {
  const { visible, output, change } = mount();
  try {
    const cost = change(-110.1, 0.4);
    const heal = change(70, 0.55);
    output.update(0.4, [cost, change(0, 0.4)], true);
    const [red] = visible;
    expect(red.textContent).toBe("−110 HP");
    expect(red.dataset.change).toBe("loss");
    const top = parseFloat(red.style.top);
    expect(top).toBeLessThan(72);
    expect(top).toBeGreaterThan(67);
    output.update(0.55, [cost, heal], true);
    const [, green] = visible;
    expect(visible.size).toBe(2);
    expect(green.textContent).toBe("+70 HP");
    expect(green.dataset.change).toBe("heal");
    expect(parseFloat(green.style.top) + parseFloat(green.style.height)).toBeLessThan(parseFloat(red.style.top));
    output.update(1.4, [], false);
    expect(red.style.visibility).toBe("hidden");
    output.update(1.4, [], true);
    expect(parseFloat(red.style.opacity)).toBeCloseTo(0.556);
    expect(parseFloat(red.style.top)).toBe(top);
    expect(parseFloat(red.style.translate.split(" ")[1])).toBeCloseTo(-18 / 11.17);
    output.update(1.6, [change(-105, 0.1)], true);
    expect([...visible]).toEqual([green]);
    output.reset();
    expect(visible.size).toBe(0);
    output.update(2, [change(-105, 2)], true);
    output.update(3.199, [change(116, 3.199)], true);
    const [old, fresh] = visible;
    expect(old).toBe(red);
    expect(fresh).toBe(green);
    const gap = parseFloat(old.style.top) + parseFloat(old.style.translate.split(" ")[1]) -
      parseFloat(fresh.style.top) - parseFloat(fresh.style.height);
    expect(gap * 11.17).toBeGreaterThanOrEqual(10);
    output.reset();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("only shows actual player changes at their cues across a manual fight", () => {
  const { visible, output, change } = mount();
  const cue = (source: string, t: number, amount: number, current: number): SceneEvent => {
    const elapsed = t + 118 / 60;
    return { ...change(amount, elapsed), t, source, current, max: 7364, elapsed };
  };
  try {
    const cost = cue("bloodrage", 5.466666666666667, -337.8, 7026.2);
    const regen = cue("regeneration", 6.06, 15.9285, 7042.1285);
    const outgoing = { kind: "damage", t: cost.t, contactTime: cost.contactTime, amount: 851,
      label: "Whirlwind", source: "whirlwind_mh", outcome: "crit", hand: "main" } as const;
    output.update(cost.contactTime, [cost, regen, outgoing], true);
    const [loss, gain] = visible;
    expect(visible.size).toBe(2);
    expect(loss.ariaLabel).toBe("bloodrage −338 HP");
    expect(loss.style.visibility).toBe("");
    expect(gain.style.visibility).toBe("hidden");
    output.update(regen.contactTime, [], true);
    expect(gain.ariaLabel).toBe("regeneration +16 HP");
    expect(gain.style.visibility).toBe("");
    const recoil = cue("reckless_swings", 9, -422.25, 6635.807);
    output.update(recoil.contactTime, [recoil], true);
    expect([...visible].map((node) => node.ariaLabel)).toEqual(["reckless swings −422 HP"]);
    const proc = cue("holy_strength", 19.97078461597728, 92.496, 6807.946);
    output.update(proc.contactTime, [recoil, proc], true);
    expect([...visible].map((node) => node.ariaLabel)).toEqual(["holy strength +92 HP"]);
    output.update(proc.contactTime + 1.2, [], true);
    expect(visible.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

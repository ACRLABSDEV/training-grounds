import * as T from "three";

export function clipPlayer(root: T.Group, clips: T.AnimationClip[], idle: string) {
  const mixer = new T.AnimationMixer(root);
  const actions = new Map(clips.map((clip) => [clip.name, mixer.clipAction(clip)]));
  const rest = actions.get(idle);
  let last: T.AnimationAction | undefined;
  let held = false;
  rest?.play();
  mixer.addEventListener("finished", () => {
    last?.fadeOut(0.12);
    rest?.reset().fadeIn(0.12).play();
    last = undefined;
  });

  function select(name: string) {
    const action = actions.get(name);
    if (!action)
      throw new Error(`Unknown clip "${name}". Available: ${[...actions.keys()].join(", ")}`);
    mixer.stopAllAction();
    last = undefined;
    action.reset().setEffectiveWeight(1);
    action.clampWhenFinished = true;
    return action;
  }

  return {
    trigger(name: string) {
      const action = actions.get(name);
      if (!action || held) return;
      last?.stop();
      rest?.fadeOut(0.06);
      action.clampWhenFinished = true;
      action.reset().setLoop(T.LoopOnce, 1).fadeIn(0.06).play();
      last = action;
    },
    pose(name: string, seconds: number) {
      if (!Number.isFinite(seconds)) throw new Error("Expected finite clip time");
      const action = select(name);
      held = true;
      action.setLoop(T.LoopOnce, 1).play();
      action.paused = true;
      action.time = T.MathUtils.clamp(seconds, 0, action.getClip().duration);
      mixer.update(0);
    },
    play(name: string) {
      const action = select(name);
      held = false;
      if (action === rest) action.setLoop(T.LoopRepeat, Infinity);
      else {
        last = action;
        action.setLoop(T.LoopOnce, 1);
      }
      action.play();
    },
    advance(dt: number) {
      mixer.update(dt);
    },
  };
}

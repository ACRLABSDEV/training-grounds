import { useMemo } from "react";
import { type App, useFrame, usePhase } from "../controller";
import { useTargetHealth } from "../scene/feedback";
import { Units } from "./Units";
import { cueSettings, windows } from "./Cues";
import { Bars } from "./Bars";
import { layout, place } from "./layout";

function Instruments({ app }: { app: App }) {
  const s = useFrame((f) => f.snapshot!);
  const mode = usePhase((f) => f.mode);
  const health = useTargetHealth();
  const settings = useMemo(() => cueSettings(app.profile.hud, app.lookup), [app]);
  return (
    <>
      <Units
        s={s}
        player={app.profile.character}
        level={app.config.encounter.targetLevel}
        healthPct={health.health}
        trace={health}
        alert={windows(s, settings).length > 0}
      />
      <Bars app={app} s={s} mode={mode} settings={settings} />
    </>
  );
}
function Messages() {
  const log = useFrame((s) => s.log);
  const count = useFrame((s) => s.count);
  return (
    <>
      <div className="log" style={place(layout.log)}>
        {log.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
      {!!count && (
        <div className="count" style={place(layout.count)}>
          {count}
        </div>
      )}
    </>
  );
}
export function Hud({ app }: { app: App }) {
  return (
    <div className="hud">
      <Instruments app={app} />
      <Messages />
    </div>
  );
}

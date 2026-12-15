import { memo, useMemo } from "react";
import { type App, useFrame, usePhase } from "../controller";
import { Units } from "./Units";
import { cueSettings } from "./Cues";
import { Bars } from "./Bars";
import { layout, place } from "./layout";
import { sameBars, sameFrames, useReadout } from "./live";

function UnitFrames({ app }: { app: App }) {
  const s = useReadout(sameFrames);
  const selected = useFrame((f) => f.selected !== null);
  const marker = useFrame((f) => f.marker ?? undefined);
  return s && (
    <Units
      s={s}
      player={app.profile.character}
      level={app.config.encounter.targetLevel}
      selected={selected}
      marker={marker}
      live
      executeFraction={app.config.encounter.executeFraction}
    />
  );
}

function Instruments({ app }: { app: App }) {
  const s = useReadout(sameBars);
  const selected = useFrame((f) => f.selected !== null);
  const marker = useFrame((f) => f.marker ?? undefined);
  const mode = usePhase((f) => f.mode);
  const settings = useMemo(() => cueSettings(app.profile.hud, app.lookup, app.config), [app, app.config]);
  return s && <Bars app={app} s={s} mode={mode} settings={settings} selected={selected} marker={marker} />;
}
function Messages() {
  const log = useFrame((s) => s.log);
  const count = useFrame((s) => s.count);
  return (
    <>
      <div className="log" data-dense={log.length >= 5 || undefined} style={place(layout.log)} role="region" aria-label="Recent actions">
        {log.map((l, i) => (
          <div key={i} data-repeated={/^\d+× /.test(l) || undefined}>{l}</div>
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
export const Hud = memo(function Hud({ app }: { app: App }) {
  return (
    <div className="hud">
      <UnitFrames app={app} />
      <Instruments app={app} />
      <Messages />
    </div>
  );
});

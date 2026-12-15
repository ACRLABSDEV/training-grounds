import { refusalWindow } from "../scene/feedbackRepeat";

type Denial = { command: string; reason: string };
type Entry = { line: string; at: number; limit: number; count: number; denial?: Denial };

export function recentLog() {
  let rows: Entry[] = [];
  return {
    reset() {
      rows = [];
    },
    append(line: string, at: number, limit: number, denial?: Denial) {
      let count = 1;
      for (let i = rows.length - 1; denial && i >= 0; i--) {
        const last = rows[i];
        if (!last.denial || limit !== last.limit || at < last.at || at >= last.at + refusalWindow) break;
        if (last.denial.command !== denial.command) continue;
        if (last.denial.reason !== denial.reason) break;
        count = last.count + 1;
        rows.splice(i, 1);
        break;
      }
      rows.push({ line, at, limit, count, denial });
      if (rows.length > limit) {
        const retainAction = rows[0].limit === limit && rows.findLastIndex((row) => !row.denial) === 0;
        rows.splice(retainAction ? 1 : 0, rows.length - limit);
      }
      return rows.map((row) => row.count === 1 ? row.line : row.count + "× " + row.line);
    },
  };
}

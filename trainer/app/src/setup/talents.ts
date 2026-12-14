import type { Catalog } from "../../../contracts/engine";

export type Trees = NonNullable<Catalog["talentTrees"]>;

export function ranks(code: string, trees: Trees) {
  const parts = code.split("-");
  return trees.map((tree, i) => tree.talents.map(({ order }) => Number(parts[i]?.[order] ?? 0)));
}

export function withRank(build: number[][], tree: number, order: number, rank: number) {
  return build.map((values, i) => values.map((current, j) =>
    i === tree && j === order ? rank : current,
  ).join("").replace(/0+$/, "")).join("-").replace(/-+$/, "");
}

export function talentError(message: string, trees: Trees, last: string, next: string) {
  const position = message.match(/puts (\d+) points in tree (\d+) position (\d+)/);
  if (position) {
    const tree = trees[Number(position[2])];
    const talent = tree?.talents[Number(position[3])];
    if (talent) return `${talent.name} allows 0 to ${talent.maxRank} points. You entered ${position[1]}.`;
    if (tree) return `${tree.name} has only ${tree.talents.length} talents. Remove the extra digits.`;
  }
  const points = message.match(/spends (\d+) points, more than (\d+)/);
  if (points) {
    const previous = ranks(last, trees);
    const added = ranks(next, trees).flatMap((values, i) => values.flatMap((value, j) =>
      value > previous[i][j] ? [trees[i].talents[j].name] : [],
    ));
    return `${added[0] ?? "This build"} would bring the total to ${points[1]} points. Spend at most ${points[2]} at level 60.`;
  }
  return message.replace(/^talent string '.*?' /s, "This talent string ");
}

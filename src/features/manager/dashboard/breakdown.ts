import type { BreakdownLevel, BreakdownRow, CategoryKind } from "@/lib/api";
import { describeChange, percent, percentChange } from "../numbers";

export const KIND_LABEL: Record<CategoryKind, string> = { inflow: "Pemasukan", outflow: "Pengeluaran" };
export const KIND_EMPTY: Record<CategoryKind, string> = {
  inflow: "Belum ada pemasukan pada periode ini.",
  outflow: "Belum ada pengeluaran pada periode ini.",
};

export const MAX_NAMED = 5;

export type Node = {
  id: string;
  level: BreakdownLevel;
  name: string;
  row: BreakdownRow;
  parent: Node | null;
  /** Empty for a leaf. A Pembelian rincian whose only item is the default Lainnya has nothing worth opening. */
  children: Node[];
  amount: number;
  count: number;
  previousAmount: number;
  previousCount: number;
};

export type Tree = {
  kind: CategoryKind;
  roots: Node[];
  amount: number;
  count: number;
  previousAmount: number;
  previousCount: number;
};

const byAmount = (a: Node, b: Node) => b.amount - a.amount || a.name.localeCompare(b.name, "id") || a.id.localeCompare(b.id);

function group(rows: BreakdownRow[], key: (row: BreakdownRow) => string | null): Map<string, BreakdownRow[]> {
  const groups = new Map<string, BreakdownRow[]>();
  for (const row of rows) {
    const id = key(row);
    if (id === null) continue;
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  return groups;
}

function toNode(row: BreakdownRow, parent: Node | null): Node {
  const id = row.level === "category" ? row.category_id : row.level === "subcategory" ? row.subcategory_id : row.item_id;
  const name = row.level === "category" ? row.category_name : row.level === "subcategory" ? row.subcategory_name : row.item_name;
  return {
    id: id ?? "",
    level: row.level,
    name: name ?? "",
    row,
    parent,
    children: [],
    amount: row.amount,
    count: row.count,
    previousAmount: row.previous_amount,
    previousCount: row.previous_count,
  };
}

export function buildTree(rows: BreakdownRow[], kind: CategoryKind): Tree {
  const mine = rows.filter((row) => row.kind === kind);
  const subs = group(mine.filter((row) => row.level === "subcategory"), (row) => row.category_id);
  const items = group(mine.filter((row) => row.level === "item"), (row) => row.subcategory_id);

  const roots = mine
    .filter((row) => row.level === "category")
    .map((row) => {
      const category = toNode(row, null);
      category.children = (subs.get(row.category_id) ?? [])
        .map((subRow) => {
          const sub = toNode(subRow, category);
          const own = (items.get(subRow.subcategory_id ?? "") ?? []).map((itemRow) => toNode(itemRow, sub));
          const onlyDefault = own.length === 1 && own[0].row.item_is_system;
          sub.children = onlyDefault ? [] : own.sort(byAmount);
          return sub;
        })
        .sort(byAmount);
      return category;
    })
    .sort(byAmount);

  const sum = (pick: (node: Node) => number) => roots.reduce((total, node) => total + pick(node), 0);
  return {
    kind,
    roots,
    amount: sum((node) => node.amount),
    count: sum((node) => node.count),
    previousAmount: sum((node) => node.previousAmount),
    previousCount: sum((node) => node.previousCount),
  };
}

export function pathOf(node: Node): string[] {
  return node.parent ? [...pathOf(node.parent), node.id] : [node.id];
}

export function resolvePath(tree: Tree, path: string[]): { node: Node | null; depth: number } {
  let node: Node | null = null;
  let level = tree.roots;
  let depth = 0;
  for (const id of path) {
    const next = level.find((candidate) => candidate.id === id);
    if (!next) break;
    node = next;
    level = next.children;
    depth += 1;
  }
  return { node, depth };
}

/** A level that cannot be shown (an id is gone, or the last node has no parts) falls back to its parent. */
export function viewPath(tree: Tree, path: string[]): string[] {
  const { node, depth } = resolvePath(tree, path);
  const found = path.slice(0, depth);
  return node && node.children.length === 0 ? found.slice(0, -1) : found;
}

export function crumbNames(kind: CategoryKind, node: Node | null): string[] {
  const names: string[] = [];
  for (let current = node; current; current = current.parent) names.unshift(current.name);
  return [KIND_LABEL[kind], ...names];
}

export function subjectOf(node: Node): string {
  return node.level === "category" || !node.parent ? node.name : `${node.parent.name} ${node.name}`;
}

export type Part = { node: Node; slot: number | null };

export function foldParts(nodes: Node[]): { named: Part[]; rest: Node[]; restAmount: number; restCount: number } {
  const named = nodes.slice(0, MAX_NAMED).map((node, slot) => ({ node, slot }));
  const rest = nodes.slice(MAX_NAMED);
  return {
    named,
    rest,
    restAmount: rest.reduce((total, node) => total + node.amount, 0),
    restCount: rest.reduce((total, node) => total + node.count, 0),
  };
}

export const shareOf = (amount: number, total: number): number => (total > 0 ? amount / total : 0);
export const shareText = (amount: number, total: number): string => `${percent(shareOf(amount, total))}%`;

export type FigureDirection = "up" | "down" | "same" | "new" | "none";

export function changeFigure(current: number, previous: number): { direction: FigureDirection; text: string } {
  if (current === 0 && previous === 0) return { direction: "none", text: "–" };
  if (previous === 0) return { direction: "new", text: "Baru" };
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.005) return { direction: "same", text: "Sama" };
  return { direction: change > 0 ? "up" : "down", text: percentChange(change) };
}

export function levelSentence(kind: CategoryKind, node: Node | null, part: Node): string {
  const scope = crumbNames(kind, node).slice(node ? 1 : 0).join(" ");
  return `Semua ${scope} adalah ${part.name} (100%).`;
}

export function levelTakeaway(kind: CategoryKind, node: Node | null, parts: Node[], total: number): string {
  const top = parts[0];
  if (!top || total <= 0) return KIND_EMPTY[kind];
  const of = node ? node.name : `semua ${KIND_LABEL[kind]}`;
  return `${top.name} paling besar: ${shareText(top.amount, total)} dari ${of}.`;
}

export function nodeTakeaway(node: Node, compared = true): string | null {
  const top = node.children[0];
  const largest = top ? `Paling besar: ${top.name} (${shareText(top.amount, node.amount)}).` : null;
  if (!compared) return largest;
  const subject = subjectOf(node);
  const change = describeChange(node.amount, node.previousAmount);
  const moved = change.direction === "none" ? `${subject} baru ada di periode ini.` : `${subject} ${change.text}.`;
  return largest ? `${moved} ${largest}` : moved;
}

/** A category is counted against the whole only; anything below it also against its parent. */
export function shareLine(node: Node, tree: Tree): string {
  const ofAll = `${shareText(node.amount, tree.amount)} dari semua ${KIND_LABEL[tree.kind]}`;
  return node.parent ? `${shareText(node.amount, node.parent.amount)} dari ${node.parent.name} · ${ofAll}` : ofAll;
}

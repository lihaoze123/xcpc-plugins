// The open `algoux/srk-collection` repository (what RankLand serves): its index
// `official/config.yaml` is a tree of type → season / province / school → contest, and each
// contest's data sits at `official/<path joined from the root>.srk.json`.

import type { BoardIndexEntry } from "@xcpc-workstation/plugin-sdk/host";

export const SRK_COLLECTION_BASES = [
  "https://cdn.jsdelivr.net/gh/algoux/srk-collection@master/official",
  "https://raw.githubusercontent.com/algoux/srk-collection/master/official",
];
export const SRK_COLLECTION_PAGE = "https://github.com/algoux/srk-collection/tree/master/official";

interface TreeNode {
  path?: string;
  name?: string;
  format?: string;
  children: TreeNode[];
}

/**
 * Parses the YAML subset `config.yaml` uses: nested block lists of `key: value` maps
 * (`path`, `name`, `format`, `children`), no quotes, anchors or flow syntax. Returns the
 * top-level list (`root.children`).
 */
export function parseCollectionYaml(text: string): TreeNode[] {
  const root: TreeNode = { children: [] };
  // Open maps by the indentation of their keys (`- key` counts the dash as indentation).
  const stack: { keyIndent: number; node: TreeNode }[] = [{ keyIndent: -1, node: root }];
  for (const raw of text.split(/\r?\n/)) {
    const body = raw.trimStart();
    if (!body || body.startsWith("#")) continue;
    const indent = raw.length - body.length;
    const item = body.startsWith("- ");
    const line = item ? body.slice(2).trimStart() : body;
    const keyIndent = item ? raw.length - line.length : indent;
    let target: TreeNode;
    if (item) {
      while (stack.length > 1 && stack[stack.length - 1].keyIndent >= keyIndent) stack.pop();
      target = { children: [] };
      stack[stack.length - 1].node.children.push(target);
      stack.push({ keyIndent, node: target });
    } else {
      while (stack.length > 1 && stack[stack.length - 1].keyIndent > keyIndent) stack.pop();
      target = stack[stack.length - 1].node;
    }
    const m = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    if (key === "path" || key === "name" || key === "format") target[key] = m[2].trim();
  }
  return root.children;
}

const DATE_PREFIX = /^(\d{4})-([\d?]{2})-([\d?]{2})\s+(.*)$/;
const YEAR_ONLY = /^\d{4}$/;

/** A contest day at 00:00 in China (UTC+8), as Unix seconds. */
function chinaMidnight(y: number, m: number, d: number): number {
  return Math.floor(Date.UTC(y, m - 1, d) / 1000) - 8 * 3600;
}

/**
 * Index entries from the tree: `group` is the path of names above each contest (at most two),
 * the short name is the leaf name without its date (a bare year takes the name above it), and
 * entries keep the tree's order (newest season first, provinces as listed).
 */
export function collectionEntries(text: string): BoardIndexEntry[] {
  const out: BoardIndexEntry[] = [];
  const seen = new Set<string>();
  const walk = (nodes: TreeNode[], paths: string[], names: string[]) => {
    for (const node of nodes) {
      const path = node.path?.trim();
      if (!path || path.includes("..") || path.includes("/")) continue;
      const name = node.name?.trim() ?? path;
      if (node.children.length > 0) {
        walk(node.children, [...paths, path], [...names, name]);
        continue;
      }
      if (node.format && node.format !== "srk.json") continue;
      const id = [...paths, path].join("/");
      if (seen.has(id)) continue;
      seen.add(id);
      const dated = name.match(DATE_PREFIX);
      const rest = dated ? dated[4].trim() : name;
      const parent = names[names.length - 1];
      const short = YEAR_ONLY.test(rest) && parent ? parent : rest;
      const year = dated ? Number(dated[1]) : undefined;
      const group = names.slice(0, 2);
      const title = parent ? `${parent} ${rest}` : rest;
      out.push({
        id,
        title,
        year,
        group: group.length > 0 ? group : undefined,
        short_title: short || undefined,
        start_time: dated && !dated[2].includes("?") && !dated[3].includes("?") ? chinaMidnight(Number(dated[1]), Number(dated[2]), Number(dated[3])) : undefined,
        protocol: "plugin",
        url: `${SRK_COLLECTION_PAGE}/${paths.join("/")}`,
      });
    }
  };
  walk(parseCollectionYaml(text), [], []);
  return out;
}

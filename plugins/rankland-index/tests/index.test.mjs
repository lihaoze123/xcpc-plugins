import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.resolve(__dirname, "..");
const builtEntryPath = path.join(pluginRoot, "dist", "index.js");

function loadBuiltPlugin(httpHandler) {
  assert.ok(
    fs.existsSync(builtEntryPath),
    `Expected built plugin bundle at ${builtEntryPath}; run vite build first.`,
  );
  const source = fs.readFileSync(builtEntryPath, "utf8");
  const kvStore = new Map();
  const sandbox = {
    module: { exports: {} },
    exports: {},
    host: {
      http: {
        fetch(req) {
          return httpHandler(req);
        },
      },
      kv: {
        get(key) {
          return kvStore.has(key) ? kvStore.get(key) : null;
        },
        set(key, val) {
          kvStore.set(key, val);
        },
        delete(key) {
          return kvStore.delete(key);
        },
      },
    },
    console,
  };
  sandbox.exports = sandbox.module.exports;
  vm.runInNewContext(source, sandbox, { filename: "index.js" });
  return { exports: sandbox.module.exports, kvStore };
}

test("manifest declares narrow domains, info_source capability, and [[board_sources]]", () => {
  const manifest = fs.readFileSync(path.join(pluginRoot, "manifest.toml"), "utf8");
  assert.match(manifest, /id\s*=\s*"rankland-index"/);
  assert.match(manifest, /capabilities\s*=\s*\["info_source"\]/);
  assert.match(manifest, /"cdn\.jsdelivr\.net"/);
  assert.match(manifest, /"raw\.githubusercontent\.com"/);
  assert.doesNotMatch(manifest, /algoux\.(org|cn)/);
  assert.doesNotMatch(manifest, /xcpcio\.com/);
  assert.doesNotMatch(manifest, /id\s*=\s*"xcpcio"/);
  assert.match(manifest, /\[\[board_sources\]\]/);
  // License guard: no .srk.json data files bundled inside plugin directory.
  const files = fs.readdirSync(pluginRoot, { recursive: true }).map(String);
  assert.equal(
    files.some((f) => f.endsWith(".srk.json")),
    false,
    "Must never bundle AGPL-3.0 srk-collection data files in plugin package",
  );
});

test("RankLand reads algoux/srk-collection: tree groups, short names, jsDelivr then GitHub raw", () => {
  const configYaml = `root:
  children:
    - path: icpc
      name: ICPC
      children:
        - path: icpc2026
          name: ICPC 2026 (51st)
          children:
            - path: icpc2026xi_an
              format: srk.json
              name: 2026-10-18 西安站
            - path: icpc2026nanjing
              format: srk.json
              name: 2026-11-08 南京站
        - path: icpc2016
          name: ICPC 2016 (41st)
          children:
            - path: icpc2016harbin
              format: srk.json
              name: 2016-??-?? 哈尔滨站
    - path: provincial
      name: 省赛
      children:
        - path: bj
          name: 北京市赛
          children:
            - path: bjcpc2026
              format: srk.json
              name: 2026-05-10 2026
    - path: ucup
      name: Universal Cup
      children:
        - path: ucup3rdfinals
          format: srk.json
          name: 2026-05-10 The 3rd Finals
`;

  const srkFixture = {
    type: "general",
    version: "0.3.14",
    contest: {
      title: { fallback: "2025 CCPC Demo Site", text: { "zh-CN": "2025 CCPC 示例赛站" } },
      startAt: "2025-11-02T01:00:00Z",
      duration: [5, "h"],
      frozenDuration: [1, "h"],
    },
    problems: [{ alias: "A" }, { alias: "B" }, { alias: "C" }],
    series: [
      {
        segments: [
          { style: "gold", count: 5 },
          { style: "silver", count: 10 },
          { style: "bronze", count: 15 },
        ],
      },
    ],
    markers: [{ id: "girl", label: "女队" }],
    rows: [
      {
        user: {
          id: "u1",
          name: "Demo Team 1",
          organization: "Demo Univ",
          teamMembers: [{ name: "Member A" }, { name: "Member B" }],
          official: true,
          markers: ["girl"],
        },
        statuses: [
          { result: "FB", time: [12, "min"], tries: 2 },
          { result: "RJ", time: [45, "min"], tries: 2 },
          { result: "FZ", time: [260, "min"], tries: 1 },
        ],
      },
    ],
  };

  const requested = [];
  const { exports: plugin } = loadBuiltPlugin((req) => {
    requested.push(req.url);
    if (req.url === "https://cdn.jsdelivr.net/gh/algoux/srk-collection@master/official/config.yaml") {
      return { status: 200, headers: {}, body: configYaml };
    }
    // jsDelivr fails for the data file: the plugin falls back to GitHub raw.
    if (req.url === "https://raw.githubusercontent.com/algoux/srk-collection/master/official/icpc/icpc2026/icpc2026xi_an.srk.json") {
      return { status: 200, headers: {}, body: JSON.stringify(srkFixture) };
    }
    return { status: 404, headers: {}, body: "Not Found" };
  });

  const index = plugin.fetchBoardIndex({ boardSourceId: "rankland" });
  const plain = JSON.parse(JSON.stringify(index.contests));
  assert.deepEqual(
    plain.map((c) => [c.id, c.group, c.short_title]),
    [
      ["icpc/icpc2026/icpc2026xi_an", ["ICPC", "ICPC 2026 (51st)"], "西安站"],
      ["icpc/icpc2026/icpc2026nanjing", ["ICPC", "ICPC 2026 (51st)"], "南京站"],
      ["icpc/icpc2016/icpc2016harbin", ["ICPC", "ICPC 2016 (41st)"], "哈尔滨站"],
      ["provincial/bj/bjcpc2026", ["省赛", "北京市赛"], "北京市赛"],
      ["ucup/ucup3rdfinals", ["Universal Cup"], "The 3rd Finals"],
    ],
  );
  assert.equal(plain[0].protocol, "plugin");
  assert.equal(plain[0].year, 2026);
  assert.equal(plain[0].title, "ICPC 2026 (51st) 西安站");
  assert.equal(new Date(plain[0].start_time * 1000).toISOString(), "2026-10-17T16:00:00.000Z");
  assert.equal(plain[2].start_time, undefined);
  assert.equal(plain[2].year, 2016);
  assert.equal(plain[3].title, "北京市赛 2026");

  const contest = plugin.fetchBoardContest({
    boardSourceId: "rankland",
    contestId: "icpc/icpc2026/icpc2026xi_an",
  });
  assert.deepEqual(requested.slice(-2), [
    "https://cdn.jsdelivr.net/gh/algoux/srk-collection@master/official/icpc/icpc2026/icpc2026xi_an.srk.json",
    "https://raw.githubusercontent.com/algoux/srk-collection/master/official/icpc/icpc2026/icpc2026xi_an.srk.json",
  ]);
  assert.equal(contest.meta.title, "2025 CCPC 示例赛站");
  assert.equal(contest.meta.duration_seconds, 18000);
  assert.equal(contest.meta.frozen_seconds, 3600);
  assert.deepEqual(JSON.parse(JSON.stringify(contest.meta.medals)), {
    gold: 5,
    silver: 10,
    bronze: 15,
  });
  assert.equal(contest.teams.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(contest.teams[0].members)), [
    "Member A",
    "Member B",
  ]);
  // Problem A (FB, tries=2) -> 1 REJECTED + 1 AC; Problem B (RJ, tries=2) -> 2 REJECTED; Problem C (FZ) -> 1 PENDING.
  assert.equal(contest.runs.length, 5);
  assert.equal(contest.runs[0].status, "REJECTED");
  assert.equal(contest.runs[1].status, "AC");
  assert.equal(contest.runs[1].timestamp_seconds, 720);
  assert.equal(contest.runs[4].status, "PENDING");
});

test("Rejects path traversal in contestId", () => {
  const { exports: plugin } = loadBuiltPlugin(() => {
    throw new Error("Should not fetch for invalid contestId");
  });
  assert.throws(
    () =>
      plugin.fetchBoardContest({
        boardSourceId: "rankland",
        contestId: "../etc/passwd",
      }),
    /Invalid contest id/,
  );
});

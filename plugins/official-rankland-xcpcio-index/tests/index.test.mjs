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
  assert.match(manifest, /id\s*=\s*"official-rankland-xcpcio-index"/);
  assert.match(manifest, /capabilities\s*=\s*\["info_source"\]/);
  assert.match(manifest, /"cdn\.algoux\.cn"/);
  assert.match(manifest, /"rl\.algoux\.org"/);
  assert.match(manifest, /"board\.xcpcio\.com"/);
  assert.match(manifest, /\[\[board_sources\]\]/);
  // License guard: no .srk.json data files bundled inside plugin directory.
  const files = fs.readdirSync(pluginRoot, { recursive: true }).map(String);
  assert.equal(
    files.some((f) => f.endsWith(".srk.json")),
    false,
    "Must never bundle AGPL-3.0 srk-collection data files in plugin package",
  );
});

test("XCPCIO fetchBoardIndex & fetchBoardContest parse synthetic offline fixtures", () => {
  const xcpcioIndexFixture = {
    icpc: {
      "49th": {
        example_city: {
          board_link: "/icpc/49th/example-city",
          config: {
            contest_name: "2025 ICPC Example City Regional",
            start_time: 1761440400,
            end_time: 1761458400,
            frozen_time: 3600,
            problem_id: ["A", "B", "C", "D"],
          },
        },
      },
    },
  };

  const xcpcioConfigFixture = {
    contest_name: "2025 ICPC Example City Regional",
    start_time: 1761440400,
    end_time: 1761458400,
    frozen_time: 3600,
    penalty: 1200,
    problem_id: ["A", "B", "C"],
    group: { official: "正式队", unofficial: "打星队" },
    medal: { official: { gold: 10, silver: 20, bronze: 30 } },
  };

  const xcpcioTeamsFixture = {
    t1: {
      name: "Synthetic Alpha",
      organization: "Example Univ",
      members: ["Alice", "Bob", "Carol"],
      official: true,
    },
    t2: {
      name: "Synthetic Beta",
      organization: "Demo Institute",
      group: ["unofficial"],
    },
  };

  const xcpcioRunsFixture = [
    {
      submission_id: "101",
      team_id: "t1",
      problem_id: 0,
      timestamp: 300000, // milliseconds -> normalized to 300s
      status: "WRONG_ANSWER",
    },
    {
      submission_id: "102",
      team_id: "t1",
      problem_id: "A",
      timestamp: 420, // seconds
      status: "ACCEPTED",
    },
    {
      submission_id: "103",
      team_id: "t2",
      problem_id: 1,
      timestamp: 15000,
      status: "PENDING",
    },
  ];

  const { exports: plugin } = loadBuiltPlugin((req) => {
    if (req.url === "https://board-data.xcpcio.com/data/index/contest_list.json") {
      return { status: 200, headers: {}, body: JSON.stringify(xcpcioIndexFixture) };
    }
    if (req.url === "https://board-data.xcpcio.com/data/icpc/49th/example-city/config.json") {
      return { status: 200, headers: {}, body: JSON.stringify(xcpcioConfigFixture) };
    }
    if (req.url === "https://board-data.xcpcio.com/data/icpc/49th/example-city/team.json") {
      return { status: 200, headers: {}, body: JSON.stringify(xcpcioTeamsFixture) };
    }
    if (req.url === "https://board-data.xcpcio.com/data/icpc/49th/example-city/run.json") {
      return { status: 200, headers: {}, body: JSON.stringify(xcpcioRunsFixture) };
    }
    throw new Error(`Unexpected URL: ${req.url}`);
  });

  const index = plugin.fetchBoardIndex({ boardSourceId: "xcpcio" });
  assert.equal(index.contests.length, 1);
  assert.equal(index.contests[0].id, "icpc/49th/example-city");
  assert.equal(index.contests[0].protocol, "xcpcio");
  assert.equal(index.contests[0].year, 2025);
  assert.equal(index.contests[0].category, "icpc");
  assert.equal(
    index.contests[0].data_url,
    "https://board-data.xcpcio.com/data/icpc/49th/example-city",
  );

  const contest = plugin.fetchBoardContest({
    boardSourceId: "xcpcio",
    contestId: "icpc/49th/example-city",
  });
  assert.equal(contest.meta.title, "2025 ICPC Example City Regional");
  assert.equal(contest.meta.penalty_minutes, 20);
  assert.deepEqual(JSON.parse(JSON.stringify(contest.meta.medals)), {
    gold: 10,
    silver: 20,
    bronze: 30,
  });
  assert.equal(contest.teams.length, 2);
  assert.equal(contest.runs.length, 3);
  assert.equal(contest.runs[0].timestamp_seconds, 300);
  assert.equal(contest.runs[0].status, "WA");
  assert.equal(contest.runs[1].status, "AC");
  assert.equal(contest.runs[2].status, "PENDING");
});

test("RankLand fetchBoardIndex (JSON + RSS fallback) & fetchBoardContest parse synthetic SRK v0.3.14", () => {
  const ranklandCollectionFixture = {
    contests: [
      {
        id: "ccpc-2025-demo",
        title: { fallback: "2025 CCPC Demo Site", text: { "zh-CN": "2025 CCPC 示例赛站" } },
        startAt: "2025-11-02T01:00:00Z",
        duration: [5, "h"],
        fileId: "demo-file-01",
        problemCount: 3,
      },
    ],
  };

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

  const { exports: plugin } = loadBuiltPlugin((req) => {
    if (req.url === "https://rl.algoux.org/api/v1/collection/official") {
      return { status: 200, headers: {}, body: JSON.stringify(ranklandCollectionFixture) };
    }
    if (req.url === "https://cdn.algoux.cn/rankland/file/demo-file-01/ccpc-2025-demo.srk.json") {
      return { status: 200, headers: {}, body: JSON.stringify(srkFixture) };
    }
    throw new Error(`Unexpected URL: ${req.url}`);
  });

  const index = plugin.fetchBoardIndex({ boardSourceId: "rankland" });
  assert.equal(index.contests.length, 1);
  assert.equal(index.contests[0].id, "ccpc-2025-demo");
  assert.equal(index.contests[0].protocol, "srk");
  assert.equal(
    index.contests[0].data_url,
    "https://cdn.algoux.cn/rankland/file/demo-file-01/ccpc-2025-demo.srk.json",
  );

  const contest = plugin.fetchBoardContest({
    boardSourceId: "rankland",
    contestId: "ccpc-2025-demo",
  });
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

  // Verify RSS fallback when JSON endpoints return 404.
  const rssXml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <item>
    <title>2025 ICPC Demo RSS Site</title>
    <link>https://rl.algoux.org/collection/official?rankId=icpc-2025-rss-demo</link>
    <pubDate>Sun, 02 Nov 2025 01:00:00 GMT</pubDate>
  </item>
</channel></rss>`;
  const { exports: rssPlugin } = loadBuiltPlugin((req) => {
    if (req.url === "https://rl.algoux.org/rss/official.xml") {
      return { status: 200, headers: {}, body: rssXml };
    }
    return { status: 404, headers: {}, body: "Not Found" };
  });
  const rssIndex = rssPlugin.fetchBoardIndex({ boardSourceId: "rankland" });
  assert.equal(rssIndex.contests.length, 1);
  assert.equal(rssIndex.contests[0].id, "icpc-2025-rss-demo");
  assert.equal(rssIndex.contests[0].protocol, "srk");
});

test("Rejects path traversal in contestId", () => {
  const { exports: plugin } = loadBuiltPlugin(() => {
    throw new Error("Should not fetch for invalid contestId");
  });
  assert.throws(
    () =>
      plugin.fetchBoardContest({
        boardSourceId: "xcpcio",
        contestId: "../etc/passwd",
      }),
    /Invalid contest id/,
  );
});

test("XCPCIO localized contest_name ({ fallback_lang, texts }) resolves to text, not [object Object]", () => {
  const localized = { fallback_lang: "zh-CN", texts: { "zh-CN": "第 51 届 ICPC 沈阳站", en: "The 51st ICPC Shenyang" } };
  const indexFixture = {
    icpc: {
      "51st": {
        shenyang: {
          board_link: "/icpc/51st/shenyang",
          config: { contest_name: localized, start_time: 1794704400, end_time: 1794722400 },
        },
      },
    },
  };
  const configFixture = { contest_name: localized, start_time: 1794704400, end_time: 1794722400, problem_id: ["A"] };
  const { exports: plugin } = loadBuiltPlugin((req) => {
    if (req.url.endsWith("/index/contest_list.json")) return { status: 200, headers: {}, body: JSON.stringify(indexFixture) };
    if (req.url.endsWith("/config.json")) return { status: 200, headers: {}, body: JSON.stringify(configFixture) };
    if (req.url.endsWith("/team.json")) return { status: 200, headers: {}, body: "{}" };
    if (req.url.endsWith("/run.json")) return { status: 200, headers: {}, body: "[]" };
    throw new Error(`Unexpected URL: ${req.url}`);
  });
  const index = plugin.fetchBoardIndex({ boardSourceId: "xcpcio" });
  assert.equal(index.contests[0].title, "第 51 届 ICPC 沈阳站");
  const contest = plugin.fetchBoardContest({ boardSourceId: "xcpcio", contestId: "icpc/51st/shenyang" });
  assert.equal(contest.meta.title, "第 51 届 ICPC 沈阳站");
});

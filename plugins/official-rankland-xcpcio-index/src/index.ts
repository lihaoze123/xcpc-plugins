import type {
  BoardContestContext,
  BoardContestData,
  BoardIndexContext,
  BoardIndexResult,
} from "@xcpc-workstation/plugin-sdk/host";

import {
  RANKLAND_CDN_BASE,
  RANKLAND_ORIGIN,
  XCPCIO_DATA_BASE_URL,
  parseRankLandIndexJson,
  parseRankLandRssXml,
  parseSrkContestData,
  parseXcpcioContestData,
  parseXcpcioContestList,
  sanitizeContestPath,
} from "./parsers";

const XCPCIO_INDEX_URL = `${XCPCIO_DATA_BASE_URL}/index/contest_list.json`;
const RANKLAND_INDEX_CANDIDATES = [
  `${RANKLAND_ORIGIN}/api/v1/collection/official`,
  `${RANKLAND_CDN_BASE}/srk-storage/collection/official.json`,
];
const RANKLAND_RSS_URL = `${RANKLAND_ORIGIN}/rss/official.xml`;
const RANKLAND_URL_CACHE_KEY = "rankland_data_urls_v1";

function fetchJson(url: string): unknown {
  const res = host.http.fetch({
    url,
    headers: { Accept: "application/json" },
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return JSON.parse(res.body);
}

function fetchRankLandIndex(): BoardIndexResult {
  for (const url of RANKLAND_INDEX_CANDIDATES) {
    try {
      const res = host.http.fetch({
        url,
        headers: { Accept: "application/json" },
      });
      const trimmed = res.body.trim();
      if (
        res.status >= 200 &&
        res.status < 300 &&
        (trimmed.startsWith("{") || trimmed.startsWith("["))
      ) {
        const contests = parseRankLandIndexJson(JSON.parse(trimmed));
        if (contests.length > 0) {
          cacheRankLandUrls(contests);
          return { contests };
        }
      }
    } catch {
      // Try next public endpoint.
    }
  }

  // Fallback to RankLand official RSS feed for live index discovery.
  const rss = host.http.fetch({
    url: RANKLAND_RSS_URL,
    headers: { Accept: "application/rss+xml, application/xml, text/xml" },
  });
  if (rss.status < 200 || rss.status >= 300) {
    throw new Error(`HTTP ${rss.status} fetching RankLand index`);
  }
  const contests = parseRankLandRssXml(rss.body);
  cacheRankLandUrls(contests);
  return { contests };
}

function cacheRankLandUrls(contests: BoardIndexResult["contests"]): void {
  const map: Record<string, string> = {};
  for (const c of contests) {
    if (c.data_url && c.data_url.startsWith("https://")) {
      map[c.id] = c.data_url;
    }
  }
  try {
    host.kv.set(RANKLAND_URL_CACHE_KEY, map);
  } catch {
    // Non-fatal if KV unavailable.
  }
}

function resolveRankLandUrl(contestId: string): string {
  const safeId = sanitizeContestPath(contestId);
  try {
    const cached = host.kv.get<Record<string, string>>(RANKLAND_URL_CACHE_KEY);
    const hit = cached?.[safeId];
    if (typeof hit === "string" && hit.startsWith("https://")) {
      return hit;
    }
  } catch {
    // Fall back to default CDN storage path.
  }
  return `${RANKLAND_CDN_BASE}/srk-storage/${safeId}.srk.json`;
}

export function fetchBoardIndex(ctx: BoardIndexContext): BoardIndexResult {
  if (ctx.boardSourceId === "xcpcio") {
    const payload = fetchJson(XCPCIO_INDEX_URL);
    return { contests: parseXcpcioContestList(payload) };
  }
  if (ctx.boardSourceId === "rankland") {
    return fetchRankLandIndex();
  }
  throw new Error(`Unsupported boardSourceId: "${ctx.boardSourceId}"`);
}

export function fetchBoardContest(ctx: BoardContestContext): BoardContestData {
  const safeId = sanitizeContestPath(ctx.contestId);
  if (ctx.boardSourceId === "xcpcio") {
    const base = `${XCPCIO_DATA_BASE_URL}/${safeId}`;
    const config = fetchJson(`${base}/config.json`);
    const teams = fetchJson(`${base}/team.json`);
    const runs = fetchJson(`${base}/run.json`);
    return parseXcpcioContestData(safeId, config, teams, runs);
  }
  if (ctx.boardSourceId === "rankland") {
    const url = resolveRankLandUrl(safeId);
    const srk = fetchJson(url);
    return parseSrkContestData(safeId, srk);
  }
  throw new Error(`Unsupported boardSourceId: "${ctx.boardSourceId}"`);
}

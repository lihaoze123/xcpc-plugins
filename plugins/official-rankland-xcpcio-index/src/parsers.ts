import type {
  BoardContestData,
  BoardGroup,
  BoardIndexEntry,
  BoardMedals,
  BoardRun,
  BoardRunStatus,
  BoardTeam,
} from "@xcpc-workstation/plugin-sdk/host";

export const XCPCIO_BASE_URL = "https://board.xcpcio.com";
export const XCPCIO_DATA_BASE_URL = "https://board-data.xcpcio.com/data";
export const RANKLAND_ORIGIN = "https://rl.algoux.org";
export const RANKLAND_CDN_BASE = "https://cdn.algoux.cn";

/** Normalizes a Unix timestamp that may be in seconds, milliseconds, or nanoseconds to Unix seconds. */
export function normalizeUnixSeconds(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    if (raw > 1e15) return Math.floor(raw / 1e9);
    if (raw > 1e12) return Math.floor(raw / 1e3);
    return Math.floor(raw);
  }
  if (typeof raw === "string" && raw.trim()) {
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) {
      return normalizeUnixSeconds(num);
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.floor(parsed / 1000);
    }
  }
  return undefined;
}

/** Normalizes a relative contest offset (seconds / ms / ns) to elapsed seconds. */
export function normalizeRelativeSeconds(
  raw: unknown,
  durationSeconds = 18000,
): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Heuristic: if timestamp is far larger than contest duration, step down from ns or ms.
  const limit = Math.max(durationSeconds * 4, 86400);
  if (n > limit * 1e6) return Math.floor(n / 1e9);
  if (n > limit) return Math.floor(n / 1e3);
  return Math.floor(n);
}

/** Converts an SRK duration/time tuple like `[5, "h"]`, `[300, "min"]`, `[18000, "s"]` to seconds. */
export function parseSrkTimeSeconds(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.floor(raw));
  }
  if (Array.isArray(raw) && raw.length >= 2) {
    const val = Number(raw[0]);
    const unit = String(raw[1] ?? "s").toLowerCase();
    if (!Number.isFinite(val)) return undefined;
    if (unit === "h" || unit === "hr" || unit === "hour" || unit === "hours") {
      return Math.max(0, Math.round(val * 3600));
    }
    if (unit === "min" || unit === "m" || unit === "minute" || unit === "minutes") {
      return Math.max(0, Math.round(val * 60));
    }
    if (unit === "ms" || unit === "millisecond" || unit === "milliseconds") {
      return Math.max(0, Math.floor(val / 1000));
    }
    return Math.max(0, Math.floor(val));
  }
  return undefined;
}

const TEXT_LANG_ORDER = ["zh-CN", "zh_CN", "zh", "en-US", "en_US", "en"];

/**
 * Extracts display text from a localized string: a plain `string`, SRK `{ fallback, text }`, or
 * XCPCIO 2025+ `{ fallback_lang, texts }`.
 */
export function resolveSrkText(raw: unknown): string {
  if (typeof raw === "string") return raw.trim();
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (obj.texts && typeof obj.texts === "object") {
      const map = obj.texts as Record<string, unknown>;
      const keys = typeof obj.fallback_lang === "string" ? [obj.fallback_lang, ...TEXT_LANG_ORDER] : TEXT_LANG_ORDER;
      for (const key of keys) {
        const val = map[key];
        if (typeof val === "string" && val.trim()) return val.trim();
      }
      for (const val of Object.values(map)) {
        if (typeof val === "string" && val.trim()) return val.trim();
      }
    }
    if (obj.text && typeof obj.text === "object") {
      const map = obj.text as Record<string, unknown>;
      for (const key of ["zh-CN", "zh", "en", "en-US"]) {
        if (typeof map[key] === "string" && map[key].trim()) {
          return map[key].trim();
        }
      }
      for (const val of Object.values(map)) {
        if (typeof val === "string" && val.trim()) return val.trim();
      }
    }
    if (typeof obj.fallback === "string" && obj.fallback.trim()) {
      return obj.fallback.trim();
    }
    if (typeof obj.original === "string" && obj.original.trim()) {
      return obj.original.trim();
    }
  }
  return "";
}

export function inferContestCategory(idOrPath: string, title: string): string {
  const hay = `${idOrPath} ${title}`.toLowerCase();
  if (hay.includes("provincial") || hay.includes("省赛")) return "provincial";
  if (hay.includes("invitational") || hay.includes("邀请赛")) return "invitational";
  if (hay.includes("ccpc")) return "ccpc";
  if (hay.includes("icpc")) return "icpc";
  return "custom";
}

export function inferContestYear(
  startTime: number | undefined,
  idOrPath: string,
  title: string,
): number | undefined {
  if (startTime && startTime > 0) {
    const y = new Date(startTime * 1000).getUTCFullYear();
    if (y >= 1990 && y <= 2100) return y;
  }
  const m = `${title} ${idOrPath}`.match(/\b(20\d{2}|199\d)\b/);
  return m ? Number(m[1]) : undefined;
}

export function normalizeRunStatus(raw: unknown): BoardRunStatus {
  const s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (s === "AC" || s === "ACCEPTED" || s === "CORRECT" || s === "OK" || s === "FB") {
    return "AC";
  }
  if (s === "WA" || s === "WRONG_ANSWER") return "WA";
  if (s === "TLE" || s === "TIME_LIMIT_EXCEEDED") return "TLE";
  if (s === "MLE" || s === "MEMORY_LIMIT_EXCEEDED") return "MLE";
  if (s === "RE" || s === "RTE" || s === "RUNTIME_ERROR") return "RE";
  if (s === "CE" || s === "COMPILATION_ERROR" || s === "COMPILE_ERROR") return "CE";
  if (s === "PENDING" || s === "FROZEN" || s === "FZ" || s === "RUNNING" || s === "JUDGING" || s === "?") {
    return "PENDING";
  }
  return "REJECTED";
}

export function sanitizeContestPath(rawId: string): string {
  const cleaned = rawId.trim().replace(/^\/+|\/+$/g, "");
  if (
    !cleaned ||
    cleaned.includes("..") ||
    cleaned.includes("\\") ||
    cleaned.includes("://")
  ) {
    throw new Error(`Invalid contest id: "${rawId}"`);
  }
  return cleaned;
}

// ---- XCPCIO Parsers ----

export function parseXcpcioContestList(
  payload: unknown,
  dataBaseUrl = XCPCIO_DATA_BASE_URL,
  webBaseUrl = XCPCIO_BASE_URL,
): BoardIndexEntry[] {
  const entries: BoardIndexEntry[] = [];
  const seen = new Set<string>();
  const baseData = dataBaseUrl.replace(/\/+$/, "");
  const baseWeb = webBaseUrl.replace(/\/+$/, "");

  function pushContest(rawPath: string, node: Record<string, unknown>): void {
    const cfg =
      node.config && typeof node.config === "object"
        ? (node.config as Record<string, unknown>)
        : node;
    const title = resolveSrkText(cfg.contest_name ?? cfg.title ?? cfg.name);
    if (!title) return;

    const linkRaw =
      typeof node.board_link === "string" && node.board_link.trim()
        ? node.board_link.trim()
        : rawPath;
    let id: string;
    try {
      id = sanitizeContestPath(linkRaw);
    } catch {
      return;
    }
    if (seen.has(id)) return;
    seen.add(id);

    const startTime = normalizeUnixSeconds(cfg.start_time);
    const endTime = normalizeUnixSeconds(cfg.end_time);
    const durationSeconds =
      startTime && endTime && endTime > startTime ? endTime - startTime : 18000;
    const frozenSeconds =
      typeof cfg.frozen_time === "number" && cfg.frozen_time >= 0
        ? Math.floor(cfg.frozen_time)
        : 3600;
    const problemIds = Array.isArray(cfg.problem_id) ? cfg.problem_id : undefined;
    const year = inferContestYear(startTime, id, title);
    const category = inferContestCategory(id, title);

    entries.push({
      id,
      title,
      year,
      category,
      start_time: startTime,
      duration_seconds: durationSeconds,
      frozen_seconds: frozenSeconds,
      problem_count: problemIds ? problemIds.length : undefined,
      protocol: "xcpcio",
      data_url: `${baseData}/${id}`,
      url: `${baseWeb}/${id}`,
      tags: [category, ...(year ? [String(year)] : [])],
    });
  }

  function walk(node: unknown, pathParts: string[]): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          const hint = String(rec.board_link ?? rec.id ?? "");
          pushContest(hint || pathParts.join("/"), rec);
        }
      }
      return;
    }
    const obj = node as Record<string, unknown>;
    if (
      (obj.config && typeof obj.config === "object") ||
      typeof obj.contest_name === "string" ||
      typeof obj.board_link === "string"
    ) {
      pushContest(pathParts.join("/"), obj);
      return;
    }
    for (const [key, val] of Object.entries(obj)) {
      walk(val, [...pathParts, key]);
    }
  }

  walk(payload, []);
  entries.sort((a, b) => (b.start_time ?? 0) - (a.start_time ?? 0) || a.id.localeCompare(b.id));
  return entries;
}

function parseXcpcioMedals(raw: unknown): BoardMedals | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const target =
    obj.official && typeof obj.official === "object"
      ? (obj.official as Record<string, unknown>)
      : obj;
  if (Array.isArray(target) && target.length >= 3) {
    const [g, s, b] = target.map(Number);
    if ([g, s, b].every((n) => Number.isFinite(n) && n >= 0)) {
      return { gold: g, silver: s, bronze: b };
    }
  }
  const g = typeof target.gold === "number" ? target.gold : undefined;
  const s = typeof target.silver === "number" ? target.silver : undefined;
  const b = typeof target.bronze === "number" ? target.bronze : undefined;
  if (g !== undefined || s !== undefined || b !== undefined) {
    // Ratios are typically <= 1.0 when non-integer; integers > 1 are counts.
    if (
      (g !== undefined && g > 0 && g < 1) ||
      (s !== undefined && s > 0 && s < 1) ||
      (b !== undefined && b > 0 && b < 1)
    ) {
      return { gold_ratio: g, silver_ratio: s, bronze_ratio: b };
    }
    return {
      gold: g !== undefined ? Math.floor(g) : undefined,
      silver: s !== undefined ? Math.floor(s) : undefined,
      bronze: b !== undefined ? Math.floor(b) : undefined,
    };
  }
  return undefined;
}

export function parseXcpcioContestData(
  contestId: string,
  configRaw: unknown,
  teamsRaw: unknown,
  runsRaw: unknown,
  webBaseUrl = XCPCIO_BASE_URL,
): BoardContestData {
  const id = sanitizeContestPath(contestId);
  const cfg =
    configRaw && typeof configRaw === "object"
      ? (configRaw as Record<string, unknown>)
      : {};
  const title = resolveSrkText(cfg.contest_name ?? cfg.title) || id;
  const startTime = normalizeUnixSeconds(cfg.start_time);
  const endTime = normalizeUnixSeconds(cfg.end_time);
  const durationSeconds =
    startTime && endTime && endTime > startTime ? endTime - startTime : 18000;
  const frozenSeconds =
    typeof cfg.frozen_time === "number" && cfg.frozen_time >= 0
      ? Math.floor(cfg.frozen_time)
      : 3600;

  const problemLabels = Array.isArray(cfg.problem_id)
    ? cfg.problem_id.map((p) => String(p))
    : [];
  const labelToIndex = new Map<string, number>();
  problemLabels.forEach((lbl, idx) => labelToIndex.set(lbl, idx));

  const rawPenalty = typeof cfg.penalty === "number" ? cfg.penalty : 1200;
  const penaltyMinutes = rawPenalty > 180 ? Math.round(rawPenalty / 60) : Math.round(rawPenalty);

  const groups: BoardGroup[] = [];
  if (cfg.group && typeof cfg.group === "object" && !Array.isArray(cfg.group)) {
    for (const [gid, gname] of Object.entries(cfg.group as Record<string, unknown>)) {
      groups.push({ id: gid, name: String(gname ?? gid) });
    }
  }

  const teams: BoardTeam[] = [];
  const rawTeamList: Array<[string, Record<string, unknown>]> = [];
  if (Array.isArray(teamsRaw)) {
    for (const item of teamsRaw) {
      if (item && typeof item === "object") {
        const rec = item as Record<string, unknown>;
        const tid = String(rec.team_id ?? rec.id ?? "").trim();
        if (tid) rawTeamList.push([tid, rec]);
      }
    }
  } else if (teamsRaw && typeof teamsRaw === "object") {
    for (const [tid, val] of Object.entries(teamsRaw as Record<string, unknown>)) {
      if (val && typeof val === "object") {
        rawTeamList.push([tid, val as Record<string, unknown>]);
      }
    }
  }

  for (const [tid, rec] of rawTeamList) {
    const name = String(rec.name ?? tid).trim() || tid;
    const org =
      typeof rec.organization === "string" && rec.organization.trim()
        ? rec.organization.trim()
        : undefined;
    const members = Array.isArray(rec.members)
      ? rec.members.map((m) => String(m)).filter(Boolean)
      : [];
    const teamGroups: string[] = [];
    if (Array.isArray(rec.group)) {
      teamGroups.push(...rec.group.map((g) => String(g)).filter(Boolean));
    } else if (typeof rec.group === "string" && rec.group.trim()) {
      teamGroups.push(rec.group.trim());
    } else {
      if (rec.official === true) teamGroups.push("official");
      if (rec.unofficial === true) teamGroups.push("unofficial");
      if (rec.girl === true) teamGroups.push("girl");
    }
    teams.push({
      team_id: tid,
      name,
      organization: org,
      members,
      groups: teamGroups,
    });
  }

  const runs: BoardRun[] = [];
  const rawRuns = Array.isArray(runsRaw) ? runsRaw : [];
  let maxProblemIdx = problemLabels.length > 0 ? problemLabels.length - 1 : -1;
  for (let i = 0; i < rawRuns.length; i++) {
    const item = rawRuns[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const teamId = String(rec.team_id ?? "").trim();
    if (!teamId) continue;

    let problemIndex: number;
    if (typeof rec.problem_id === "number" && Number.isInteger(rec.problem_id) && rec.problem_id >= 0) {
      problemIndex = rec.problem_id;
    } else {
      const lbl = String(rec.problem_id ?? "");
      const mapped = labelToIndex.get(lbl);
      if (mapped !== undefined) {
        problemIndex = mapped;
      } else {
        const parsed = Number(lbl);
        if (!Number.isInteger(parsed) || parsed < 0) continue;
        problemIndex = parsed;
      }
    }
    if (problemIndex > maxProblemIdx) maxProblemIdx = problemIndex;

    const runId = String(rec.submission_id ?? rec.run_id ?? rec.id ?? `run-${i + 1}`);
    const timestampSeconds = normalizeRelativeSeconds(rec.timestamp, durationSeconds);
    const status = normalizeRunStatus(rec.status);
    runs.push({
      run_id: runId,
      team_id: teamId,
      problem_index: problemIndex,
      timestamp_seconds: timestampSeconds,
      status,
    });
  }

  const problemCount = Math.max(problemLabels.length, maxProblemIdx + 1, 0);
  const finalLabels =
    problemLabels.length >= problemCount
      ? problemLabels
      : Array.from({ length: problemCount }, (_, idx) =>
          problemLabels[idx] ?? String.fromCharCode(65 + (idx % 26)),
        );

  const year = inferContestYear(startTime, id, title);
  return {
    meta: {
      id,
      title,
      year,
      category: inferContestCategory(id, title),
      start_time: startTime,
      duration_seconds: durationSeconds,
      frozen_seconds: frozenSeconds,
      problem_count: problemCount,
      problem_labels: finalLabels,
      penalty_minutes: penaltyMinutes > 0 ? penaltyMinutes : 20,
      medals: parseXcpcioMedals(cfg.medal),
      groups,
      url: `${webBaseUrl.replace(/\/+$/, "")}/${id}`,
    },
    teams,
    runs,
  };
}

// ---- RankLand (.srk.json v0.3.14) Parsers ----

function ensureHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("https://")) return undefined;
  return trimmed;
}

export function parseRankLandIndexJson(payload: unknown): BoardIndexEntry[] {
  const entries: BoardIndexEntry[] = [];
  const seen = new Set<string>();

  function pushItem(rec: Record<string, unknown>): void {
    const rawId = String(rec.id ?? rec.rankId ?? rec.srkId ?? rec.slug ?? "").trim();
    const title = resolveSrkText(rec.title ?? rec.name);
    if (!rawId || !title) return;
    let id: string;
    try {
      id = sanitizeContestPath(rawId);
    } catch {
      return;
    }
    if (seen.has(id)) return;
    seen.add(id);

    const startTime = normalizeUnixSeconds(rec.startAt ?? rec.start_time ?? rec.date);
    const durationSeconds = parseSrkTimeSeconds(rec.duration) ?? 18000;
    const year =
      typeof rec.year === "number"
        ? rec.year
        : inferContestYear(startTime, id, title);
    const category = inferContestCategory(id, title);

    let dataUrl = ensureHttpsUrl(rec.srkUrl ?? rec.data_url ?? rec.srk);
    if (!dataUrl && typeof rec.fileId === "string" && rec.fileId.trim()) {
      dataUrl = `${RANKLAND_CDN_BASE}/rankland/file/${rec.fileId.trim()}/${id}.srk.json`;
    } else if (!dataUrl && typeof rec.storagePath === "string" && rec.storagePath.trim()) {
      const p = rec.storagePath.trim().replace(/^\/+/, "");
      dataUrl = `${RANKLAND_CDN_BASE}/srk-storage/${p}`;
    }

    const pageUrl =
      ensureHttpsUrl(rec.url) ??
      `${RANKLAND_ORIGIN}/collection/official?rankId=${encodeURIComponent(id)}`;

    entries.push({
      id,
      title,
      year,
      category,
      start_time: startTime,
      duration_seconds: durationSeconds,
      frozen_seconds: 3600,
      problem_count: typeof rec.problemCount === "number" ? rec.problemCount : undefined,
      protocol: "srk",
      data_url: dataUrl,
      url: pageUrl,
      tags: [category, ...(year ? [String(year)] : [])],
    });
  }

  function walk(node: unknown): void {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    if ((obj.id || obj.rankId || obj.srkId) && (obj.title || obj.name)) {
      pushItem(obj);
    }
    for (const key of ["contests", "items", "list", "groups", "children", "data", "ranks"]) {
      if (obj[key]) walk(obj[key]);
    }
  }

  walk(payload);
  entries.sort((a, b) => (b.start_time ?? 0) - (a.start_time ?? 0) || a.id.localeCompare(b.id));
  return entries;
}

/** Fallback parser for RankLand RSS feed (`<item><title>...</title><link>...?rankId=...</link></item>`). */
export function parseRankLandRssXml(xml: string): BoardIndexEntry[] {
  const entries: BoardIndexEntry[] = [];
  const seen = new Set<string>();
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const linkMatch = block.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
    const pubMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const title = titleMatch ? titleMatch[1].trim() : "";
    const link = linkMatch ? linkMatch[1].trim() : "";
    if (!title || !link) continue;

    const rankIdMatch = link.match(/[?&]rankId=([a-zA-Z0-9._/-]+)/);
    const rawId = rankIdMatch ? decodeURIComponent(rankIdMatch[1]) : "";
    if (!rawId) continue;
    let id: string;
    try {
      id = sanitizeContestPath(rawId);
    } catch {
      continue;
    }
    if (seen.has(id)) continue;
    seen.add(id);

    const startTime = pubMatch ? normalizeUnixSeconds(pubMatch[1]) : undefined;
    const year = inferContestYear(startTime, id, title);
    const category = inferContestCategory(id, title);

    entries.push({
      id,
      title,
      year,
      category,
      start_time: startTime,
      duration_seconds: 18000,
      frozen_seconds: 3600,
      protocol: "srk",
      data_url: `${RANKLAND_CDN_BASE}/srk-storage/${id}.srk.json`,
      url: link.startsWith("https://")
        ? link
        : `${RANKLAND_ORIGIN}/collection/official?rankId=${encodeURIComponent(id)}`,
      tags: [category, ...(year ? [String(year)] : [])],
    });
  }
  return entries;
}

export function parseSrkContestData(contestId: string, srkRaw: unknown): BoardContestData {
  const id = sanitizeContestPath(contestId);
  const srk =
    srkRaw && typeof srkRaw === "object" ? (srkRaw as Record<string, unknown>) : {};
  const contest =
    srk.contest && typeof srk.contest === "object"
      ? (srk.contest as Record<string, unknown>)
      : {};
  const title = resolveSrkText(contest.title) || id;
  const startTime = normalizeUnixSeconds(contest.startAt);
  const durationSeconds = parseSrkTimeSeconds(contest.duration) ?? 18000;
  const frozenSeconds = parseSrkTimeSeconds(contest.frozenDuration) ?? 3600;

  const rawProblems = Array.isArray(srk.problems) ? srk.problems : [];
  const problemLabels = rawProblems.map((p, idx) => {
    if (p && typeof p === "object") {
      const alias = (p as Record<string, unknown>).alias;
      if (typeof alias === "string" && alias.trim()) return alias.trim();
    }
    return String.fromCharCode(65 + (idx % 26));
  });

  // Extract medal counts from `series` segments if present.
  let medals: BoardMedals | undefined;
  const rawSeries = Array.isArray(srk.series) ? srk.series : [];
  for (const s of rawSeries) {
    if (!s || typeof s !== "object") continue;
    const segments = (s as Record<string, unknown>).segments;
    if (!Array.isArray(segments)) continue;
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    for (const seg of segments) {
      if (!seg || typeof seg !== "object") continue;
      const segObj = seg as Record<string, unknown>;
      const count = typeof segObj.count === "number" ? segObj.count : 0;
      const style = String(segObj.style ?? "").toLowerCase();
      const segTitle = resolveSrkText(segObj.title).toLowerCase();
      if (style === "gold" || segTitle.includes("gold") || segTitle.includes("金")) {
        gold += count;
      } else if (style === "silver" || segTitle.includes("silver") || segTitle.includes("银")) {
        silver += count;
      } else if (style === "bronze" || segTitle.includes("bronze") || segTitle.includes("铜")) {
        bronze += count;
      }
    }
    if (gold > 0 || silver > 0 || bronze > 0) {
      medals = { gold, silver, bronze };
      break;
    }
  }

  const groups: BoardGroup[] = [];
  const rawMarkers = Array.isArray(srk.markers) ? srk.markers : [];
  for (const mk of rawMarkers) {
    if (!mk || typeof mk !== "object") continue;
    const mkObj = mk as Record<string, unknown>;
    const mkId = String(mkObj.id ?? "").trim();
    if (!mkId) continue;
    groups.push({ id: mkId, name: resolveSrkText(mkObj.label) || mkId });
  }

  const teams: BoardTeam[] = [];
  const runs: BoardRun[] = [];
  const rawRows = Array.isArray(srk.rows) ? srk.rows : [];
  let runSeq = 0;

  for (let rowIdx = 0; rowIdx < rawRows.length; rowIdx++) {
    const row = rawRows[rowIdx];
    if (!row || typeof row !== "object") continue;
    const rowObj = row as Record<string, unknown>;
    const user =
      rowObj.user && typeof rowObj.user === "object"
        ? (rowObj.user as Record<string, unknown>)
        : {};
    const teamId = String(user.id ?? `team-${rowIdx + 1}`).trim() || `team-${rowIdx + 1}`;
    const teamName = resolveSrkText(user.name) || teamId;
    const org = resolveSrkText(user.organization) || undefined;
    const members = Array.isArray(user.teamMembers)
      ? user.teamMembers
          .map((m) =>
            m && typeof m === "object"
              ? resolveSrkText((m as Record<string, unknown>).name)
              : String(m ?? ""),
          )
          .filter(Boolean)
      : [];
    const teamGroups: string[] = [];
    if (Array.isArray(user.markers)) {
      teamGroups.push(...user.markers.map((g) => String(g)).filter(Boolean));
    }
    if (user.official === false) {
      if (!teamGroups.includes("unofficial")) teamGroups.push("unofficial");
    } else if (!teamGroups.includes("official")) {
      teamGroups.push("official");
    }

    teams.push({
      team_id: teamId,
      name: teamName,
      organization: org,
      members,
      groups: teamGroups,
    });

    const statuses = Array.isArray(rowObj.statuses) ? rowObj.statuses : [];
    for (let pIdx = 0; pIdx < statuses.length; pIdx++) {
      const st = statuses[pIdx];
      if (!st || typeof st !== "object") continue;
      const stObj = st as Record<string, unknown>;
      const result = String(stObj.result ?? "").trim().toUpperCase();
      if (!result) continue;
      const tries =
        typeof stObj.tries === "number" && stObj.tries > 0 ? Math.floor(stObj.tries) : 1;
      const timeSec = parseSrkTimeSeconds(stObj.time) ?? 0;

      if (result === "AC" || result === "FB") {
        const failed = Math.max(0, tries - 1);
        for (let k = 0; k < failed; k++) {
          runSeq += 1;
          const failSec = Math.max(0, timeSec - (failed - k) * 60);
          runs.push({
            run_id: `srk-${runSeq}`,
            team_id: teamId,
            problem_index: pIdx,
            timestamp_seconds: failSec,
            status: "REJECTED",
          });
        }
        runSeq += 1;
        runs.push({
          run_id: `srk-${runSeq}`,
          team_id: teamId,
          problem_index: pIdx,
          timestamp_seconds: timeSec,
          status: "AC",
        });
      } else if (result === "FZ" || result === "?") {
        runSeq += 1;
        runs.push({
          run_id: `srk-${runSeq}`,
          team_id: teamId,
          problem_index: pIdx,
          timestamp_seconds: timeSec || Math.max(0, durationSeconds - frozenSeconds),
          status: "PENDING",
        });
      } else if (result === "RJ" || result === "WA" || result === "TLE" || result === "MLE" || result === "RE" || result === "CE") {
        const normStatus = normalizeRunStatus(result);
        for (let k = 0; k < tries; k++) {
          runSeq += 1;
          runs.push({
            run_id: `srk-${runSeq}`,
            team_id: teamId,
            problem_index: pIdx,
            timestamp_seconds: timeSec,
            status: normStatus,
          });
        }
      }
    }
  }

  const year = inferContestYear(startTime, id, title);
  return {
    meta: {
      id,
      title,
      year,
      category: inferContestCategory(id, title),
      start_time: startTime,
      duration_seconds: durationSeconds,
      frozen_seconds: frozenSeconds,
      problem_count: problemLabels.length,
      problem_labels: problemLabels,
      penalty_minutes: 20,
      medals,
      groups,
      url: `${RANKLAND_ORIGIN}/collection/official?rankId=${encodeURIComponent(id)}`,
    },
    teams,
    runs,
  };
}

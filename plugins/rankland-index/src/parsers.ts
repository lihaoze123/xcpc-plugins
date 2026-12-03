import type {
  BoardContestData,
  BoardGroup,
  BoardMedals,
  BoardRun,
  BoardRunStatus,
  BoardTeam,
} from "@xcpc-workstation/plugin-sdk/host";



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

// ---- RankLand (.srk.json v0.3.14) Parsers ----

export function parseSrkContestData(contestId: string, srkRaw: unknown, pageUrl?: string): BoardContestData {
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
      start_time: startTime,
      duration_seconds: durationSeconds,
      frozen_seconds: frozenSeconds,
      problem_count: problemLabels.length,
      problem_labels: problemLabels,
      penalty_minutes: 20,
      medals,
      groups,
      url: pageUrl,
    },
    teams,
    runs,
  };
}

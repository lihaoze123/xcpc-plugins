import type {
  BoardContestContext,
  BoardContestData,
  BoardIndexContext,
  BoardIndexResult,
} from "@xcpc-workstation/plugin-sdk/host";

import { parseSrkContestData, sanitizeContestPath } from "./parsers";
import { collectionEntries, SRK_COLLECTION_BASES, SRK_COLLECTION_PAGE } from "./srkCollection";

function fetchText(url: string, accept: string): string {
  const res = host.http.fetch({ url, headers: { Accept: accept } });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.body;
}

/** `official/<file>` from srk-collection: jsDelivr first, then GitHub raw. */
function fetchCollectionFile(file: string, accept: string): string {
  let lastError: unknown;
  for (const base of SRK_COLLECTION_BASES) {
    try {
      return fetchText(`${base}/${file}`, accept);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Cannot fetch ${file}`);
}

export function fetchBoardIndex(ctx: BoardIndexContext): BoardIndexResult {
  if (ctx.boardSourceId === "rankland") {
    return { contests: collectionEntries(fetchCollectionFile("config.yaml", "text/yaml, text/plain")) };
  }
  throw new Error(`Unsupported boardSourceId: "${ctx.boardSourceId}"`);
}

export function fetchBoardContest(ctx: BoardContestContext): BoardContestData {
  const safeId = sanitizeContestPath(ctx.contestId);
  if (ctx.boardSourceId === "rankland") {
    const srk = JSON.parse(fetchCollectionFile(`${safeId}.srk.json`, "application/json"));
    const parent = safeId.split("/").slice(0, -1).join("/");
    return parseSrkContestData(safeId, srk, `${SRK_COLLECTION_PAGE}/${parent}`);
  }
  throw new Error(`Unsupported boardSourceId: "${ctx.boardSourceId}"`);
}

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

export function computeFileSha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function getCliArgValue(argv, flag) {
  const idx = argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < argv.length) {
    return argv[idx + 1];
  }
  return null;
}

export function verifyIndex({
  distDir = path.join(repoRoot, "dist-repo"),
  indexPath = path.join(distDir, "index.json"),
  rootIndexPath = path.join(repoRoot, "index.json"),
  checkRoot = false,
  allowOrphanZips = false,
} = {}) {
  const errors = [];

  if (!fs.existsSync(indexPath)) {
    return {
      ok: false,
      officialCount: 0,
      communityCount: 0,
      errors: [`Index file not found: ${indexPath}`],
    };
  }

  let catalog;
  let rawIndex;
  try {
    rawIndex = fs.readFileSync(indexPath, "utf8");
    catalog = JSON.parse(rawIndex);
  } catch (err) {
    return {
      ok: false,
      officialCount: 0,
      communityCount: 0,
      errors: [`Failed to parse ${indexPath}: ${err.message}`],
    };
  }

  if (!catalog || typeof catalog !== "object" || !Array.isArray(catalog.plugins)) {
    return {
      ok: false,
      officialCount: 0,
      communityCount: 0,
      errors: [`Invalid catalog structure in ${indexPath}: expected "plugins" array`],
    };
  }

  const seenIds = new Set();
  const expectedZips = new Set();
  let officialCount = 0;
  let communityCount = 0;

  for (const [idx, plugin] of catalog.plugins.entries()) {
    const label = plugin?.id ? `plugin "${plugin.id}"` : `plugins[${idx}]`;
    if (!plugin || typeof plugin !== "object") {
      errors.push(`${label}: entry is not an object`);
      continue;
    }

    const id = typeof plugin.id === "string" ? plugin.id.trim() : "";
    const version = typeof plugin.version === "string" ? plugin.version.trim() : "";
    const downloadUrl = typeof plugin.download_url === "string" ? plugin.download_url.trim() : "";
    const expectedSha = typeof plugin.sha256 === "string" ? plugin.sha256.trim().toLowerCase() : "";

    if (!id) {
      errors.push(`${label}: missing required field "id"`);
    } else if (seenIds.has(id)) {
      errors.push(`${label}: duplicate plugin id "${id}"`);
    } else {
      seenIds.add(id);
    }

    if (!version) {
      errors.push(`${label}: missing required field "version"`);
    }

    let parsedUrl = null;
    try {
      parsedUrl = new URL(downloadUrl);
      if (parsedUrl.protocol !== "https:") {
        errors.push(`${label}: download_url must use https:// (got "${downloadUrl}")`);
      }
    } catch {
      errors.push(`${label}: invalid download_url "${downloadUrl}"`);
    }

    if (!/^[0-9a-f]{64}$/.test(expectedSha)) {
      errors.push(`${label}: invalid sha256 "${plugin.sha256}"`);
    }

    if (plugin.official) {
      officialCount += 1;
      if (!id || !version) continue;

      const zipName = `${id}-${version}.zip`;
      expectedZips.add(zipName);

      if (parsedUrl) {
        const urlBase = path.posix.basename(parsedUrl.pathname);
        if (urlBase !== zipName) {
          errors.push(
            `${label}: download_url filename "${urlBase}" does not match expected "${zipName}"`,
          );
        }
      }

      const zipPath = path.join(distDir, zipName);
      if (!fs.existsSync(zipPath) || !fs.statSync(zipPath).isFile()) {
        errors.push(`${label}: missing zip archive ${zipPath}`);
        continue;
      }

      const actualSha = computeFileSha256(zipPath);
      if (actualSha !== expectedSha) {
        errors.push(
          `${label}: SHA-256 mismatch for ${zipName} (index has ${expectedSha}, file has ${actualSha})`,
        );
      }
    } else {
      communityCount += 1;
    }
  }

  if (!allowOrphanZips && fs.existsSync(distDir)) {
    const actualZips = fs
      .readdirSync(distDir)
      .filter((name) => name.endsWith(".zip"))
      .sort();
    for (const zipName of actualZips) {
      if (!expectedZips.has(zipName)) {
        errors.push(
          `Orphan zip archive in ${distDir}: "${zipName}" is not referenced by any official plugin in ${indexPath}`,
        );
      }
    }
  }

  if (checkRoot) {
    if (!fs.existsSync(rootIndexPath)) {
      errors.push(`Root index file not found: ${rootIndexPath}`);
    } else {
      try {
        const rootCatalog = JSON.parse(fs.readFileSync(rootIndexPath, "utf8"));
        if (JSON.stringify(rootCatalog) !== JSON.stringify(catalog)) {
          errors.push(
            `Root index (${rootIndexPath}) does not match dist index (${indexPath}); re-run with --write-root`,
          );
        }
      } catch (err) {
        errors.push(`Failed to parse root index ${rootIndexPath}: ${err.message}`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    officialCount,
    communityCount,
    errors,
  };
}

function main() {
  const distDir = path.resolve(
    getCliArgValue(process.argv, "--dir") || path.join(repoRoot, "dist-repo"),
  );
  const indexPath = path.resolve(
    getCliArgValue(process.argv, "--index") || path.join(distDir, "index.json"),
  );
  const rootIndexPath = path.resolve(
    getCliArgValue(process.argv, "--root-index") || path.join(repoRoot, "index.json"),
  );
  const checkRoot = process.argv.includes("--check-root");
  const allowOrphanZips = process.argv.includes("--allow-orphan-zips");

  const result = verifyIndex({
    distDir,
    indexPath,
    rootIndexPath,
    checkRoot,
    allowOrphanZips,
  });

  if (!result.ok) {
    console.error(`[verify-index] FAILED (${result.errors.length} issue(s)):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const rootSuffix = checkRoot ? " + root index.json matched" : "";
  console.log(
    `[verify-index] OK: verified ${result.officialCount} official zip(s) and ${result.communityCount} community entry(ies) in ${indexPath}${rootSuffix}`,
  );
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  main();
}

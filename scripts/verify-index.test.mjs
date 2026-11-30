import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { verifyIndex } from "./verify-index.mjs";

function makeTempFixture(t) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "xcpc-verify-index-"));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));
  const distDir = path.join(tmpDir, "dist-repo");
  fs.mkdirSync(distDir, { recursive: true });
  return {
    tmpDir,
    distDir,
    indexPath: path.join(distDir, "index.json"),
    rootIndexPath: path.join(tmpDir, "index.json"),
  };
}

function sha256Hex(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

test("verifyIndex passes when all official zips match sha256 and root index matches", (t) => {
  const { distDir, indexPath, rootIndexPath } = makeTempFixture(t);
  const zipBytes = Buffer.from("fake-zip-payload-v1");
  fs.writeFileSync(path.join(distDir, "alpha-1.0.0.zip"), zipBytes);

  const catalog = {
    name: "XCPC Official",
    plugins: [
      {
        id: "alpha",
        name: "Alpha",
        version: "1.0.0",
        description: "Official test plugin",
        download_url: "https://example.com/releases/alpha-1.0.0.zip",
        sha256: sha256Hex(zipBytes),
        official: true,
      },
      {
        id: "community-beta",
        name: "Beta",
        version: "0.2.0",
        description: "Community test plugin",
        download_url: "https://example.com/releases/community-beta-0.2.0.zip",
        sha256: "a".repeat(64),
        official: false,
      },
    ],
  };

  fs.writeFileSync(indexPath, JSON.stringify(catalog, null, 2) + "\n");
  fs.writeFileSync(rootIndexPath, JSON.stringify(catalog, null, 2) + "\n");

  const result = verifyIndex({ distDir, indexPath, rootIndexPath, checkRoot: true });
  assert.equal(result.ok, true);
  assert.equal(result.officialCount, 1);
  assert.equal(result.communityCount, 1);
  assert.deepEqual(result.errors, []);
});

test("verifyIndex fails on SHA-256 mismatch between index.json and zip file", (t) => {
  const { distDir, indexPath } = makeTempFixture(t);
  fs.writeFileSync(path.join(distDir, "luogu-1.0.0.zip"), Buffer.from("updated-zip"));

  const catalog = {
    name: "XCPC Official",
    plugins: [
      {
        id: "luogu",
        version: "1.0.0",
        download_url: "https://example.com/luogu-1.0.0.zip",
        sha256: sha256Hex(Buffer.from("stale-zip")),
        official: true,
      },
    ],
  };
  fs.writeFileSync(indexPath, JSON.stringify(catalog, null, 2));

  const result = verifyIndex({ distDir, indexPath });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /SHA-256 mismatch/.test(e)));
});

test("verifyIndex fails when official zip is missing or orphan zip is present", (t) => {
  const { distDir, indexPath } = makeTempFixture(t);
  fs.writeFileSync(path.join(distDir, "stale-0.9.0.zip"), Buffer.from("old-zip"));

  const catalog = {
    name: "XCPC Official",
    plugins: [
      {
        id: "missing-plugin",
        version: "1.0.0",
        download_url: "https://example.com/missing-plugin-1.0.0.zip",
        sha256: "b".repeat(64),
        official: true,
      },
    ],
  };
  fs.writeFileSync(indexPath, JSON.stringify(catalog, null, 2));

  const result = verifyIndex({ distDir, indexPath });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /missing zip archive/.test(e)));
  assert.ok(result.errors.some((e) => /Orphan zip archive/.test(e)));
});

test("verifyIndex fails when --check-root detects drift between dist-repo/index.json and root index.json", (t) => {
  const { distDir, indexPath, rootIndexPath } = makeTempFixture(t);
  const zipBytes = Buffer.from("zip-v1");
  fs.writeFileSync(path.join(distDir, "qoj-1.0.0.zip"), zipBytes);

  const distCatalog = {
    name: "XCPC Official",
    plugins: [
      {
        id: "qoj",
        version: "1.0.0",
        download_url: "https://example.com/qoj-1.0.0.zip",
        sha256: sha256Hex(zipBytes),
        official: true,
      },
    ],
  };
  const rootCatalog = { name: "XCPC Official", plugins: [] };

  fs.writeFileSync(indexPath, JSON.stringify(distCatalog, null, 2));
  fs.writeFileSync(rootIndexPath, JSON.stringify(rootCatalog, null, 2));

  const result = verifyIndex({ distDir, indexPath, rootIndexPath, checkRoot: true });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /Root index/.test(e)));
});

test("verifyIndex rejects duplicate ids and non-https download_url", (t) => {
  const { distDir, indexPath } = makeTempFixture(t);
  const catalog = {
    name: "XCPC Official",
    plugins: [
      {
        id: "dup",
        version: "1.0.0",
        download_url: "http://example.com/dup-1.0.0.zip",
        sha256: "not-a-sha",
        official: false,
      },
      {
        id: "dup",
        version: "1.0.0",
        download_url: "https://example.com/dup-1.0.0.zip",
        sha256: "c".repeat(64),
        official: false,
      },
    ],
  };
  fs.writeFileSync(indexPath, JSON.stringify(catalog, null, 2));

  const result = verifyIndex({ distDir, indexPath });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => /must use https:\/\//.test(e)));
  assert.ok(result.errors.some((e) => /invalid sha256/.test(e)));
  assert.ok(result.errors.some((e) => /duplicate plugin id/.test(e)));
});

import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const TESTS_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TESTS_DIR, "../..")
const SCRIPT_PATH = join(REPO_ROOT, "scripts/split-fonts.mjs")
const SOURCE_FONT_REL = "src/assets/fonts/LXGWWenkai-Regular.woff2"
const SOURCE_FONT_PATH = join(REPO_ROOT, SOURCE_FONT_REL)
const FONT_OUT_REL = "public/fonts/lxgw-wenkai"
const CACHE_DIR_REL = ".astro/split-fonts-cache"

/**
 * @param {string} rootDir
 */
function runSplitFonts(rootDir) {
  return spawnSync(process.execPath, [SCRIPT_PATH], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      SPLIT_FONTS_ROOT: rootDir,
    },
    encoding: "utf8",
  })
}

/**
 * @param {string} cssContent
 * @returns {string[]}
 */
function extractReferencedWoff2(cssContent) {
  const files = new Set()
  const pattern = /url\(["']?\.?\/?([^)"']+\.woff2)["']?\)/g
  for (const match of cssContent.matchAll(pattern)) {
    const fileName = match[1]
    if (fileName) {
      files.add(fileName)
    }
  }
  return [...files]
}

describe("split-fonts integration", () => {
  it("splits fonts, hits cache, recovers deleted chunks, and fails on missing source", async () => {
    assert.ok(
      existsSync(SOURCE_FONT_PATH),
      `Source font not found: ${SOURCE_FONT_PATH}`,
    )

    const workDir = await mkdtemp(join(tmpdir(), "blog-split-fonts-"))
    const missingSourceDir = await mkdtemp(
      join(tmpdir(), "blog-split-fonts-missing-"),
    )

    try {
      const targetFontPath = join(workDir, SOURCE_FONT_REL)
      await mkdir(dirname(targetFontPath), { recursive: true })
      await symlink(SOURCE_FONT_PATH, targetFontPath)

      const outDir = join(workDir, FONT_OUT_REL)
      const cssPath = join(outDir, "result.css")
      const cacheDir = join(workDir, CACHE_DIR_REL)

      const firstRun = runSplitFonts(workDir)
      assert.equal(
        firstRun.status,
        0,
        `First run failed: ${firstRun.stderr || firstRun.stdout}`,
      )
      assert.ok(existsSync(cssPath), "result.css should be generated")

      const cssContent = await readFile(cssPath, "utf8")
      const referencedWoff2 = extractReferencedWoff2(cssContent)
      assert.ok(
        referencedWoff2.length > 0,
        "result.css should reference at least one .woff2 file",
      )

      for (const fileName of referencedWoff2) {
        const chunkPath = join(outDir, fileName)
        assert.ok(
          existsSync(chunkPath),
          `Referenced chunk missing: ${fileName}`,
        )
        const chunkStat = await stat(chunkPath)
        assert.ok(chunkStat.size > 0, `Chunk should be non-empty: ${fileName}`)
      }

      assert.ok(existsSync(cacheDir), "Cache directory should exist in .astro")
      const cacheEntries = await readdir(cacheDir)
      assert.ok(
        cacheEntries.length > 0,
        "Cache hash file should be written to .astro/split-fonts-cache/",
      )
      assert.equal(
        existsSync(join(outDir, ".split-hash")),
        false,
        "Cache hash must not be written into public/",
      )

      const initialMtimeMs = (await stat(cssPath)).mtimeMs

      const secondRun = runSplitFonts(workDir)
      assert.equal(
        secondRun.status,
        0,
        `Second run failed: ${secondRun.stderr || secondRun.stdout}`,
      )
      assert.match(
        secondRun.stdout,
        /cache hit, skipped\./,
        `Expected cache hit output, got: ${secondRun.stdout}`,
      )
      const cachedMtimeMs = (await stat(cssPath)).mtimeMs
      assert.equal(
        cachedMtimeMs,
        initialMtimeMs,
        "result.css mtime should remain unchanged on cache hit",
      )

      const deletedChunkName = referencedWoff2[0]
      if (!deletedChunkName) {
        throw new assert.AssertionError({
          message: "Expected at least one chunk to delete",
        })
      }
      const deletedChunkPath = join(outDir, deletedChunkName)
      await rm(deletedChunkPath)
      assert.equal(existsSync(deletedChunkPath), false)

      const recoveryRun = runSplitFonts(workDir)
      assert.equal(
        recoveryRun.status,
        0,
        `Recovery run failed: ${recoveryRun.stderr || recoveryRun.stdout}`,
      )
      assert.doesNotMatch(
        recoveryRun.stdout,
        /cache hit, skipped\./,
        "Deleting a referenced chunk should invalidate cache",
      )
      assert.ok(
        existsSync(deletedChunkPath),
        `Deleted chunk should be restored: ${deletedChunkName}`,
      )

      const missingRun = runSplitFonts(missingSourceDir)
      assert.notEqual(
        missingRun.status,
        0,
        "Missing source font should exit with non-zero status",
      )
    } finally {
      await rm(workDir, { recursive: true, force: true })
      await rm(missingSourceDir, { recursive: true, force: true })
    }
  })
})

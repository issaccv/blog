import { createHash } from "node:crypto"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { fontSplit } from "cn-font-split"

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url))
const ROOT_DIR = process.env.SPLIT_FONTS_ROOT
  ? resolve(process.env.SPLIT_FONTS_ROOT)
  : DEFAULT_ROOT
const CACHE_DIR = resolve(ROOT_DIR, ".astro/split-fonts-cache")

/**
 * @typedef {{
 *   name: string
 *   inputPath: string
 *   outDir: string
 *   options: {
 *     chunkSize: number
 *     testHtml: boolean
 *     reporter: boolean
 *     silent: boolean
 *     css: {
 *       fontFamily: string
 *       fontWeight: string
 *       fontStyle: string
 *       fontDisplay: string
 *     }
 *   }
 * }} FontTask
 */

/** @type {FontTask[]} */
const FONT_TASKS = [
  {
    name: "XWWenkai",
    inputPath: resolve(ROOT_DIR, "src/assets/fonts/LXGWWenkai-Regular.woff2"),
    outDir: resolve(ROOT_DIR, "public/fonts/lxgw-wenkai"),
    options: {
      chunkSize: 70 * 1024,
      testHtml: false,
      reporter: false,
      silent: true,
      css: {
        fontFamily: "XWWenkai",
        fontWeight: "400",
        fontStyle: "normal",
        fontDisplay: "fallback",
      },
    },
  },
]

const WOFF2_URL_PATTERN = /url\(\s*["']?\.\/([^"'()\s]+\.woff2)["']?\s*\)/g

/**
 * @param {Buffer} fontBuffer
 * @param {FontTask["options"]} options
 */
function computeTaskHash(fontBuffer, options) {
  return createHash("sha256")
    .update(fontBuffer)
    .update(JSON.stringify(options))
    .digest("hex")
}

/**
 * @param {string} cssContent
 * @returns {string[]}
 */
function extractSubsetFiles(cssContent) {
  /** @type {Set<string>} */
  const files = new Set()
  for (const match of cssContent.matchAll(WOFF2_URL_PATTERN)) {
    const filename = match[1]
    if (filename) {
      files.add(filename)
    }
  }
  return [...files]
}

/**
 * @param {string} outDir
 * @param {string} cssFile
 */
async function hasAllSubsetFiles(outDir, cssFile) {
  const cssContent = await readFile(cssFile, "utf8")
  const subsetFiles = extractSubsetFiles(cssContent)
  if (subsetFiles.length === 0) {
    return false
  }
  return subsetFiles.every((filename) => existsSync(resolve(outDir, filename)))
}

/**
 * @param {FontTask} task
 */
async function runFontTask(task) {
  const fontBuffer = await readFile(task.inputPath)
  const expectedHash = computeTaskHash(fontBuffer, task.options)
  const hashFile = resolve(CACHE_DIR, `${task.name}.hash`)
  const cssFile = resolve(task.outDir, "result.css")

  if (existsSync(hashFile) && existsSync(cssFile)) {
    const cachedHash = (await readFile(hashFile, "utf8")).trim()
    if (
      cachedHash === expectedHash &&
      (await hasAllSubsetFiles(task.outDir, cssFile))
    ) {
      console.log(`[split-fonts] ${task.name}: cache hit, skipped.`)
      return
    }
  }

  console.log(`[split-fonts] ${task.name}: splitting font subsets...`)
  await rm(task.outDir, { recursive: true, force: true })
  await mkdir(task.outDir, { recursive: true })
  await mkdir(CACHE_DIR, { recursive: true })

  await fontSplit({
    input: new Uint8Array(fontBuffer),
    outDir: task.outDir,
    ...task.options,
  })

  await writeFile(hashFile, `${expectedHash}\n`, "utf8")
  console.log(`[split-fonts] ${task.name}: done.`)
}

for (const task of FONT_TASKS) {
  await runFontTask(task)
}

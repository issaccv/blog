import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readdir, readFile, stat } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const TESTS_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TESTS_DIR, "../..")
const DIST_DIR = join(REPO_ROOT, "dist")
const BLOG_CONTENT_DIR = join(REPO_ROOT, "src/content/blog")

/**
 * @returns {Promise<{ slug: string; date: number }[]>}
 */
async function collectPublishedPosts() {
  const entries = await readdir(BLOG_CONTENT_DIR, { withFileTypes: true })
  /** @type {{ slug: string; date: number }[]} */
  const posts = []

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const postFile = join(BLOG_CONTENT_DIR, entry.name, "index.md")
    if (!existsSync(postFile)) continue

    const raw = await readFile(postFile, "utf8")
    const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ""
    if (/^\s*draft:\s*true\b/m.test(frontmatter)) continue

    const dateMatch = frontmatter.match(/^\s*date:\s*(.+)$/m)
    const dateValue = dateMatch?.[1]?.trim().replace(/^['"]|['"]$/g, "") ?? ""
    posts.push({
      slug: entry.name.toLowerCase(),
      date: Date.parse(dateValue) || 0,
    })
  }

  return posts.sort((a, b) => b.date - a.date)
}

/**
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
async function collectHtmlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  /** @type {string[]} */
  const files = []

  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectHtmlFiles(fullPath)))
    } else if (entry.isFile() && entry.name.endsWith(".html")) {
      files.push(fullPath)
    }
  }

  return files
}

/**
 * @param {string} rawUrl
 * @returns {boolean}
 */
function isLocalAssetOrRoute(rawUrl) {
  const trimmed = rawUrl.trim()
  if (!trimmed || trimmed.startsWith("#")) return false
  return !/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(trimmed)
}

/**
 * @param {string} htmlFile
 * @param {string} rawUrl
 * @returns {boolean}
 */
function localTargetExists(htmlFile, rawUrl) {
  const withoutHash = rawUrl.split("#")[0] ?? ""
  const cleanPath = (withoutHash.split("?")[0] ?? "").trim()
  if (!cleanPath) return true

  let decodedPath = cleanPath
  try {
    decodedPath = decodeURIComponent(cleanPath)
  } catch {
    decodedPath = cleanPath
  }

  const basePath = decodedPath.startsWith("/")
    ? join(DIST_DIR, decodedPath.slice(1))
    : resolve(dirname(htmlFile), decodedPath)

  if (existsSync(basePath)) return true
  if (existsSync(join(basePath, "index.html"))) return true
  if (existsSync(`${basePath}.html`)) return true
  return false
}

/**
 * @param {string} content
 * @returns {Map<string, string[]>}
 */
function parseHeadersRules(content) {
  /** @type {Map<string, string[]>} */
  const rules = new Map()
  let currentPath = ""

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith("#")) continue

    if (!/^\s/.test(rawLine)) {
      currentPath = trimmed
      if (!rules.has(currentPath)) {
        rules.set(currentPath, [])
      }
      continue
    }

    if (currentPath) {
      rules.get(currentPath)?.push(trimmed)
    }
  }

  return rules
}

function assertDistExists() {
  assert.ok(
    existsSync(join(DIST_DIR, "index.html")),
    "dist/index.html not found. Please run `npm run build` before running build-output tests.",
  )
}

describe("build output integration", () => {
  it("renders all published blog posts with expected content fixes", async () => {
    assertDistExists()
    const publishedPosts = await collectPublishedPosts()
    assert.ok(publishedPosts.length > 0, "Expected at least one published post")

    for (const { slug } of publishedPosts) {
      const pagePath = join(DIST_DIR, "blog", slug, "index.html")
      assert.ok(existsSync(pagePath), `Missing blog page: ${pagePath}`)
      const fileStat = await stat(pagePath)
      assert.ok(fileStat.size > 0, `Empty blog page: ${pagePath}`)
    }

    const dnsmasqHtml = await readFile(
      join(DIST_DIR, "blog/2019-02-05-aliyun-dnsmasq/index.html"),
      "utf8",
    )
    assert.equal(
      dnsmasqHtml.includes(":new_moon_with_face:"),
      false,
      "Raw emoji shortcode :new_moon_with_face: should not appear",
    )
    assert.equal(
      dnsmasqHtml.includes(":mask:"),
      false,
      "Raw emoji shortcode :mask: should not appear",
    )

    const lambdaHtml = await readFile(
      join(DIST_DIR, "blog/2019-07-28-aws-lambda-part1/index.html"),
      "utf8",
    )
    assert.ok(
      lambdaHtml.includes('data-callout="note"'),
      "AWS Lambda Part 1 should render a note callout",
    )
  })

  it("excludes upstream placeholder artifacts and font cache hash files", () => {
    assertDistExists()

    const forbiddenPaths = [
      "projects/index.html",
      "static/preview-1.png",
      "static/preview-2.png",
      "static/preview-3.png",
      "static/preview-4.png",
      "fonts/lxgw-wenkai/.split-hash",
    ]

    for (const relPath of forbiddenPaths) {
      assert.equal(
        existsSync(join(DIST_DIR, relPath)),
        false,
        `Forbidden artifact should not exist in dist/: ${relPath}`,
      )
    }
  })

  it("generates valid rss.xml, filtered sitemap-0.xml, and robots.txt", async () => {
    assertDistExists()

    const rssXml = await readFile(join(DIST_DIR, "rss.xml"), "utf8")
    assert.match(rssXml, /^<\?xml version="1\.0"/)
    assert.ok(rssXml.includes("<rss ") && rssXml.includes("</rss>"))
    assert.ok(rssXml.includes("<channel>") && rssXml.includes("</channel>"))
    const publishedPosts = await collectPublishedPosts()
    const rssItems = rssXml.match(/<item>/g) ?? []
    assert.equal(
      rssItems.length,
      publishedPosts.length,
      `Expected ${publishedPosts.length} RSS items, found ${rssItems.length}`,
    )

    const sitemapXml = await readFile(join(DIST_DIR, "sitemap-0.xml"), "utf8")
    const sitemapUrls = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (match) => match[1] ?? "",
    )
    assert.ok(sitemapUrls.length > 0, "sitemap-0.xml should contain URLs")
    assert.equal(
      sitemapUrls.some((url) => url.includes("/projects/")),
      false,
      "sitemap-0.xml should not include /projects/",
    )
    assert.equal(
      sitemapUrls.some((url) => url.includes("/tags/")),
      false,
      "sitemap-0.xml should not include /tags/",
    )
    assert.equal(
      sitemapUrls.some((url) => /\/authors\/[^/]+\/?$/.test(url)),
      false,
      "sitemap-0.xml should not include /authors/<slug>/ detail pages",
    )

    const robotsTxt = await readFile(join(DIST_DIR, "robots.txt"), "utf8")
    assert.match(
      robotsTxt,
      /Sitemap:\s*https:\/\/[^\s]+\/sitemap-index\.xml/,
      "robots.txt should point to sitemap-index.xml",
    )
  })

  it("configures immutable caching for .woff2 and non-immutable caching for result.css in _headers", async () => {
    assertDistExists()

    const headersContent = await readFile(join(DIST_DIR, "_headers"), "utf8")
    const rules = parseHeadersRules(headersContent)

    const woff2Entry = [...rules.entries()].find(([pathPattern]) =>
      pathPattern.includes(".woff2"),
    )
    if (!woff2Entry) {
      throw new assert.AssertionError({
        message: "_headers should define a rule for .woff2 files",
      })
    }
    assert.ok(
      woff2Entry[1].some(
        (header) =>
          /^Cache-Control:/i.test(header) && /immutable/i.test(header),
      ),
      ".woff2 rule should set Cache-Control with immutable",
    )

    const resultCssEntry = [...rules.entries()].find(([pathPattern]) =>
      pathPattern.includes("result.css"),
    )
    if (!resultCssEntry) {
      throw new assert.AssertionError({
        message: "_headers should define a rule for result.css",
      })
    }
    const resultCssCacheHeaders = resultCssEntry[1].filter((header) =>
      /^Cache-Control:/i.test(header),
    )
    assert.ok(
      resultCssCacheHeaders.length > 0,
      "result.css rule should define Cache-Control",
    )
    assert.equal(
      resultCssCacheHeaders.some((header) => /immutable/i.test(header)),
      false,
      "result.css Cache-Control must not contain immutable",
    )
  })

  it("has zero broken local href/src links across all generated HTML files", async () => {
    assertDistExists()

    const htmlFiles = await collectHtmlFiles(DIST_DIR)
    assert.ok(htmlFiles.length > 0, "Expected generated HTML files in dist/")

    /** @type {string[]} */
    const brokenLinks = []
    const attrPattern = /\b(?:href|src)="([^"]+)"/g

    for (const htmlFile of htmlFiles) {
      const rawHtml = await readFile(htmlFile, "utf8")
      const cleanedHtml = rawHtml
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")

      for (const match of cleanedHtml.matchAll(attrPattern)) {
        const target = match[1]
        if (!target || !isLocalAssetOrRoute(target)) continue
        if (!localTargetExists(htmlFile, target)) {
          const relSource = htmlFile.slice(DIST_DIR.length + 1)
          brokenLinks.push(`${relSource} -> ${target}`)
        }
      }
    }

    assert.deepEqual(
      brokenLinks,
      [],
      `Found broken local links:\n${brokenLinks.join("\n")}`,
    )
  })

  it("renders index.html with zh-CN, MapleMono preload, lxgw-wenkai CSS, and 3 latest posts", async () => {
    assertDistExists()

    const indexHtml = await readFile(join(DIST_DIR, "index.html"), "utf8")
    assert.match(indexHtml, /<html[^>]*\blang="zh-CN"/)
    assert.match(
      indexHtml,
      /<link[^>]*rel="preload"[^>]*href="[^"]*MapleMono[^"]*\.woff2"[^>]*>/,
    )
    assert.match(
      indexHtml,
      /<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/fonts\/lxgw-wenkai\/result\.css")(?=[^>]*\bmedia="print")(?=[^>]*\bonload=")[^>]*>/,
      "index.html should load /fonts/lxgw-wenkai/result.css non-blockingly",
    )
    assert.match(
      indexHtml,
      /<noscript>\s*<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/fonts\/lxgw-wenkai\/result\.css")[^>]*>\s*<\/noscript>/,
      "index.html should provide a <noscript> fallback for /fonts/lxgw-wenkai/result.css",
    )

    const latestSectionMatch = indexHtml.match(
      /<section class="latest"[\s\S]*?<\/section>/,
    )
    if (!latestSectionMatch) {
      throw new assert.AssertionError({
        message: "index.html should contain latest section",
      })
    }
    const latestSection = latestSectionMatch[0]

    const latestItems = latestSection.match(/<li\b/g) ?? []
    assert.equal(
      latestItems.length,
      3,
      `Expected 3 latest posts on index.html, found ${latestItems.length}`,
    )

    const latestSlugs = (await collectPublishedPosts())
      .slice(0, 3)
      .map((post) => post.slug)
    for (const slug of latestSlugs) {
      assert.ok(
        latestSection.includes(`/blog/${slug}`),
        `Latest posts section should link to /blog/${slug}`,
      )
    }
  })
})

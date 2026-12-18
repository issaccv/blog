import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readdir, readFile } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import {
  blogIdFromFilePath,
  blogIdFromPath,
  isSubpost,
  parseSubpostId,
  subpostSlug,
} from "../../src/lib/utils.ts"
import { GET as getRobotsTxt } from "../../src/pages/robots.txt.ts"

const TESTS_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TESTS_DIR, "../..")
const SRC_DIR = join(REPO_ROOT, "src")
const STYLES_DIR = join(SRC_DIR, "styles")
const BLOG_CONTENT_DIR = join(SRC_DIR, "content/blog")
const DIST_DIR = join(REPO_ROOT, "dist")

const LEGACY_CUSTOM_TAGS = [
  "dark-icon",
  "light-icon",
  "page-grid",
  "page-header",
  "page-nav",
  "page-toc",
  "page-content",
  "page-footer",
  "sidebar-inner",
  "sidebar-toggle",
  "post-actions",
  "toc-title",
  "toc-current",
  "author-info",
  "author-name",
  "author-pronouns",
  "entry-info",
  "entry-meta",
  "entry-authors",
  "entry-tags",
  "post-meta",
  "post-authors",
  "post-tags",
  "author-avatars",
  "author-names",
  "post-banner",
  "prose-content",
  "tag-count",
  "math-display",
]

const FORBIDDEN_ENGLISH_UI = [
  "Latest posts",
  "See all posts",
  "This page does not exist",
  "Toggle theme",
  "Table of contents",
  "Scroll to top",
  "Previous post:",
  "Next post:",
]

/**
 * @param {string} dir
 * @param {string[]} extensions
 * @returns {Promise<string[]>}
 */
async function collectFiles(dir, extensions) {
  const entries = await readdir(dir, { withFileTypes: true })
  /** @type {string[]} */
  const files = []
  for (const entry of entries) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, extensions)))
    } else if (
      entry.isFile() &&
      extensions.some((ext) => entry.name.endsWith(ext))
    ) {
      files.push(fullPath)
    }
  }
  return files
}

/**
 * @param {string} html
 * @returns {string}
 */
function stripScriptsAndStyles(html) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
}

/**
 * @returns {Promise<{ roots: string[]; series: Map<string, string[]> }>}
 */
async function collectPublishedBlogIds() {
  const mdFiles = await collectFiles(BLOG_CONTENT_DIR, [".md"])
  /** @type {string[]} */
  const roots = []
  /** @type {Map<string, string[]>} */
  const series = new Map()

  for (const filePath of mdFiles) {
    const raw = await readFile(filePath, "utf8")
    const frontmatter = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? ""
    if (/^\s*draft:\s*true\b/m.test(frontmatter)) continue

    const blogId = blogIdFromFilePath(filePath)
    if (!blogId) continue

    const parsed = parseSubpostId(blogId)
    if (!parsed) {
      roots.push(blogId.toLowerCase())
      continue
    }
    const parentKey = parsed.parent.toLowerCase()
    const list = series.get(parentKey) ?? []
    list.push(blogId.toLowerCase())
    series.set(parentKey, list)
  }

  return { roots, series }
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertCorePageAccessibility(html, relPath) {
  const h1Matches = html.match(/<h1\b/gi) ?? []
  assert.equal(
    h1Matches.length,
    1,
    `Expected exactly 1 <h1> in ${relPath}, found ${h1Matches.length}`,
  )

  const skipLinkTag = html.match(/<a\b[^>]*class="skip-link"[^>]*>/)?.[0]
  assert.ok(skipLinkTag, `Missing .skip-link anchor in ${relPath}`)
  assert.match(
    skipLinkTag,
    /\bhref="#main"/,
    `Skip link in ${relPath} must point to #main`,
  )

  assert.match(
    html,
    /<main\b[^>]*\bid="main"/,
    `Missing <main id="main"> in ${relPath}`,
  )

  const themeToggleTag = html.match(
    /<button\b[^>]*\bdata-theme-toggle\b[^>]*>/,
  )?.[0]
  assert.ok(themeToggleTag, `Missing theme toggle button in ${relPath}`)
  assert.match(
    themeToggleTag,
    /\baria-pressed="(?:true|false)"/,
    `Theme toggle in ${relPath} must declare aria-pressed`,
  )

  const themeMetas = html.match(/<meta\b[^>]*\bname="theme-color"[^>]*>/g) ?? []
  assert.ok(themeMetas.length > 0, `Missing theme-color meta in ${relPath}`)
  for (const meta of themeMetas) {
    const content = meta.match(/\bcontent="([^"]+)"/)?.[1]
    assert.ok(
      content === "#111111" || content === "#fcfcfc",
      `Unexpected theme-color "${content}" in ${relPath}`,
    )
  }
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertTocAccessibility(html, relPath) {
  const summaries = html.match(/<summary\b[^>]*>[\s\S]*?<\/summary>/gi) ?? []
  for (const summary of summaries) {
    assert.doesNotMatch(
      summary,
      /<a\b/i,
      `Unexpected nested <a> inside <summary> in ${relPath}`,
    )
  }

  const tocNav = html.match(/<nav\b[^>]*\bdata-toc\b[^>]*>[\s\S]*?<\/nav>/)?.[0]
  if (!tocNav) return

  const tocToggleTag = tocNav.match(
    /<button\b[^>]*\bdata-toc-toggle\b[^>]*>/,
  )?.[0]
  assert.ok(tocToggleTag, `Missing button[data-toc-toggle] in ${relPath}`)
  assert.match(
    tocToggleTag,
    /\baria-expanded="(?:true|false)"/,
    `TOC toggle in ${relPath} must set aria-expanded`,
  )
  assert.match(
    tocToggleTag,
    /\baria-controls="[^"]+"/,
    `TOC toggle in ${relPath} must set aria-controls`,
  )
  assert.doesNotMatch(
    tocNav,
    /<input\b[^>]*\btype="checkbox"/i,
    `Unexpected checkbox input in ${relPath}`,
  )
  assert.doesNotMatch(
    tocNav,
    /<summary\b/i,
    `Unexpected <summary> inside TOC in ${relPath}`,
  )
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertAvatarAndSocialLinks(html, relPath) {
  const avatarBlocks =
    html.match(/<div\b[^>]*\bdata-author-avatars\b[^>]*>[\s\S]*?<\/div>/g) ?? []
  for (const block of avatarBlocks) {
    const imgs = block.match(/<img\b[^>]*>/g) ?? []
    assert.ok(imgs.length > 0, `Expected avatar <img> in ${relPath}`)
    for (const img of imgs) {
      assertAvatarImgAttrs(img, relPath)
    }
  }

  if (relPath.startsWith("authors/")) {
    const allImgs = html.match(/<img\b[^>]*>/g) ?? []
    const authorAvatars = allImgs.filter(
      (img) => /\bwidth="64"/.test(img) && /\bheight="64"/.test(img),
    )
    assert.ok(
      authorAvatars.length > 0,
      `Expected 64x64 author avatar <img> in ${relPath}`,
    )
    for (const img of authorAvatars) {
      assertAvatarImgAttrs(img, relPath)
    }
  }

  const nonExternalAnchors =
    html.match(/<a\b[^>]*\bhref="(?:mailto:[^"]+|\/rss\.xml)"[^>]*>/g) ?? []
  for (const anchor of nonExternalAnchors) {
    assert.equal(
      anchor.includes('target="_blank"'),
      false,
      `Non-external link in ${relPath} must not open in _blank: ${anchor}`,
    )
  }
}

/**
 * @param {string} linkTag
 * @returns {boolean}
 */
function isNonBlockingStylesheetLink(linkTag) {
  const isPrintSwap =
    /\brel="stylesheet"/.test(linkTag) &&
    /\bmedia="print"/.test(linkTag) &&
    /\bonload="[^"]*media\s*=\s*['"]all['"][^"]*"/.test(linkTag)
  const isPreloadSwap =
    /\brel="preload"/.test(linkTag) &&
    /\bas="style"/.test(linkTag) &&
    /\bonload="[^"]*rel\s*=\s*['"]stylesheet['"][^"]*"/.test(linkTag)
  return isPrintSwap || isPreloadSwap
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertNonBlockingLxgwFontCss(html, relPath) {
  const htmlWithoutNoscript = html.replace(
    /<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi,
    "",
  )
  const asyncLinks =
    htmlWithoutNoscript.match(
      /<link\b[^>]*\bhref="\/fonts\/lxgw-wenkai\/result\.css"[^>]*>/gi,
    ) ?? []
  assert.ok(
    asyncLinks.length > 0,
    `Expected non-blocking /fonts/lxgw-wenkai/result.css <link> in ${relPath}`,
  )
  for (const linkTag of asyncLinks) {
    assert.ok(
      isNonBlockingStylesheetLink(linkTag),
      `Blocking /fonts/lxgw-wenkai/result.css <link> found outside <noscript> in ${relPath}: ${linkTag}`,
    )
  }

  const noscriptBlocks =
    html.match(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi) ?? []
  const hasNoscriptFallback = noscriptBlocks.some((block) =>
    /<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/fonts\/lxgw-wenkai\/result\.css")(?!.*\bmedia="print")[^>]*>/i.test(
      block,
    ),
  )
  assert.ok(
    hasNoscriptFallback,
    `Expected <noscript> stylesheet fallback for /fonts/lxgw-wenkai/result.css in ${relPath}`,
  )
}

/**
 * @param {string} imgTag
 * @param {string} relPath
 */
function assertOptimizedLocalAvatar(imgTag, relPath) {
  assertAvatarImgAttrs(imgTag, relPath)
  assert.match(
    imgTag,
    /\bsrc="\/_astro\/[^"]+"/,
    `Avatar <img> in ${relPath} must use Astro-optimized /_astro/ src: ${imgTag}`,
  )
  assert.match(
    imgTag,
    /\bsrcset="\/_astro\/[^"]+ 1x,\s*\/_astro\/[^"]+ 2x"/,
    `Avatar <img> in ${relPath} must provide 1x/2x /_astro/ srcset: ${imgTag}`,
  )
  assert.doesNotMatch(
    imgTag,
    /gravatar\.com/i,
    `Avatar <img> in ${relPath} must not reference gravatar.com: ${imgTag}`,
  )
}

/**
 * @param {string} html
 * @param {string} relPath
 * @returns {number}
 */
function assertPostMetaAvatars(html, relPath) {
  const avatarBlocks =
    html.match(/<div\b[^>]*\bdata-author-avatars\b[^>]*>[\s\S]*?<\/div>/g) ?? []
  let count = 0
  for (const block of avatarBlocks) {
    const imgs = block.match(/<img\b[^>]*>/g) ?? []
    assert.ok(imgs.length > 0, `Expected avatar <img> in ${relPath}`)
    for (const img of imgs) {
      assertOptimizedLocalAvatar(img, relPath)
      assert.match(
        img,
        /\bwidth="18"/,
        `PostMeta avatar in ${relPath} must declare width="18": ${img}`,
      )
      assert.match(
        img,
        /\bheight="18"/,
        `PostMeta avatar in ${relPath} must declare height="18": ${img}`,
      )
      count += 1
    }
  }
  return count
}

/**
 * @param {string} html
 * @param {string} relPath
 * @returns {number}
 */
function assertAuthorCardAvatars(html, relPath) {
  if (!relPath.startsWith("authors/")) return 0
  const allImgs = html.match(/<img\b[^>]*>/g) ?? []
  const authorAvatars = allImgs.filter(
    (img) => /\bwidth="64"/.test(img) && /\bheight="64"/.test(img),
  )
  assert.ok(
    authorAvatars.length > 0,
    `Expected 64x64 author avatar <img> in ${relPath}`,
  )
  for (const img of authorAvatars) {
    assertOptimizedLocalAvatar(img, relPath)
  }
  return authorAvatars.length
}

/**
 * @param {string} imgTag
 * @param {string} relPath
 */
function assertAvatarImgAttrs(imgTag, relPath) {
  assert.ok(
    /\balt=""/.test(imgTag) || /\balt(?=\s|>)/.test(imgTag),
    `Avatar <img> in ${relPath} must set empty alt: ${imgTag}`,
  )
  assert.doesNotMatch(
    imgTag,
    /\balt="[^"]+"/,
    `Avatar <img> in ${relPath} must not set non-empty alt: ${imgTag}`,
  )
  assert.ok(
    /\bloading="lazy"/.test(imgTag),
    `Avatar <img> in ${relPath} must set loading="lazy": ${imgTag}`,
  )
  assert.ok(
    /\bdecoding="async"/.test(imgTag),
    `Avatar <img> in ${relPath} must set decoding="async": ${imgTag}`,
  )
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertZhCnLocalization(html, relPath) {
  const visibleHtml = stripScriptsAndStyles(html)
  for (const phrase of FORBIDDEN_ENGLISH_UI) {
    assert.equal(
      visibleHtml.includes(phrase),
      false,
      `Found untranslated English UI "${phrase}" in ${relPath}`,
    )
  }

  const timeMatches = visibleHtml.matchAll(/<time\b[^>]*>([^<]+)<\/time>/g)
  for (const match of timeMatches) {
    const label = (match[1] ?? "").trim()
    assert.match(
      label,
      /^\d{4}年\d{1,2}月\d{1,2}日$/,
      `Expected zh-CN date format in ${relPath}, got "${label}"`,
    )
  }
}

/**
 * @param {string} html
 * @param {string} relPath
 */
function assertUniqueDocumentIds(html, relPath) {
  const withoutSvgAndCode = stripScriptsAndStyles(html).replace(
    /<svg\b[^>]*>[\s\S]*?<\/svg>/gi,
    "",
  )
  /** @type {Set<string>} */
  const seenIds = new Set()
  for (const match of withoutSvgAndCode.matchAll(/\bid="([^"]+)"/g)) {
    const id = match[1]
    if (!id) continue
    assert.equal(
      seenIds.has(id),
      false,
      `Duplicate document id="${id}" found in ${relPath}`,
    )
    seenIds.add(id)
  }
}

function assertDistExists() {
  assert.ok(
    existsSync(join(DIST_DIR, "index.html")),
    "dist/index.html not found. Please run `npm run build` first.",
  )
}

async function assertSeriesSourceContracts() {
  const blogPageSource = await readFile(
    join(SRC_DIR, "pages/blog/[...id].astro"),
    "utf8",
  )
  assert.ok(blogPageSource.includes("getBlogCatalog"))
  assert.ok(blogPageSource.includes("getAuthorMap"))
  assert.ok(blogPageSource.includes("renderCache"))
  assert.ok(blogPageSource.includes("renderCached"))
  assert.match(blogPageSource, /renderCached\(entry\)/)
  assert.match(
    blogPageSource,
    /export function renderCached[\s\S]*?renderCache\.delete\(entry\.id\)/,
  )

  const sidebarSource = await readFile(
    join(SRC_DIR, "components/Sidebar.astro"),
    "utf8",
  )
  assert.match(
    sidebarSource,
    /data-astro-prefetch=\{noPrefetch \? "false" : undefined\}/,
  )
  assert.match(
    sidebarSource,
    /setAttribute\("data-astro-prefetch",\s*"false"\)/,
  )

  const seriesReaderSource = await readFile(
    join(SRC_DIR, "components/SeriesReader.astro"),
    "utf8",
  )
  assert.match(
    seriesReaderSource,
    /setAttribute\("data-astro-prefetch",\s*"false"\)/,
  )

  const propsBlock = blogPageSource.match(/props:\s*\{[\s\S]*?\}/)?.[0] ?? ""
  assert.ok(propsBlock, "Expected props object in getStaticPaths")
  assert.equal(
    propsBlock.includes("authorMap") || propsBlock.includes("new Map"),
    false,
    "getStaticPaths props must not pass Map instances",
  )

  assert.match(blogPageSource, /<h1 data-post-heading>/)
  assert.match(blogPageSource, /<h2 data-post-heading>/)
  assert.match(blogPageSource, /data-post-article/)
  assert.match(blogPageSource, /data-crumb-label/)

  const metaPostSource = await readFile(
    join(SRC_DIR, "components/MetaPost.astro"),
    "utf8",
  )
  assert.match(metaPostSource, /\bauthors\?:/)
  assert.match(metaPostSource, /authors\s*\?\?\s*\(await getEntries/)

  const contentSource = await readFile(join(SRC_DIR, "lib/content.ts"), "utf8")
  const blogQueryMatches = contentSource.match(/getCollection\("blog"/g) ?? []
  assert.equal(
    blogQueryMatches.length,
    1,
    'getCollection("blog") must appear only once in src/lib/content.ts',
  )
  const catalogSection =
    contentSource.match(
      /export async function getBlogCatalog[\s\S]*?\n\}/,
    )?.[0] ?? ""
  assert.ok(
    catalogSection.includes('getCollection("blog"'),
    'getCollection("blog") must live inside getBlogCatalog',
  )
}

/**
 * @param {string} rootId
 * @param {string[]} subIds
 */
async function assertBuiltSeriesPost(rootId, subIds) {
  const htmlPath = join(DIST_DIR, "blog", rootId, "index.html")
  assert.ok(existsSync(htmlPath), `Missing built root post: ${htmlPath}`)
  const html = await readFile(htmlPath, "utf8")
  const h1Count = (html.match(/<h1\b/gi) ?? []).length
  assert.equal(h1Count, 1, `Expected 1 <h1> in /blog/${rootId}`)

  const articles = html.match(/<article\b[^>]*>/g) ?? []
  assert.equal(
    articles.length,
    1 + subIds.length,
    `Expected ${1 + subIds.length} <article> elements in /blog/${rootId}`,
  )
  for (const articleTag of articles) {
    assert.ok(articleTag.includes("data-post-article"))
    assert.ok(articleTag.includes("data-crumb-label="))
  }

  if (subIds.length > 0) {
    const embeddedH2Count = (
      html.match(/<h2\b[^>]*\bdata-post-heading\b/g) ?? []
    ).length
    assert.equal(
      embeddedH2Count,
      subIds.length,
      `Expected ${subIds.length} embedded <h2> headings in /blog/${rootId}`,
    )
  }

  for (const subId of subIds) {
    const subPath = join(DIST_DIR, "blog", subId, "index.html")
    assert.ok(existsSync(subPath), `Missing built subpost: ${subPath}`)
    const subHtml = await readFile(subPath, "utf8")
    assert.equal(
      (subHtml.match(/<h1\b/gi) ?? []).length,
      1,
      `Expected 1 <h1> in /blog/${subId}`,
    )
  }
}

async function assertNoLegacyTagsOrGlobalStyles() {
  const srcFiles = await collectFiles(SRC_DIR, [
    ".astro",
    ".ts",
    ".tsx",
    ".js",
    ".mjs",
    ".css",
  ])
  const legacyTagRegex = new RegExp(
    `<\\/?(?:${LEGACY_CUSTOM_TAGS.join("|")})\\b`,
  )

  for (const filePath of srcFiles) {
    const content = await readFile(filePath, "utf8")
    assert.doesNotMatch(
      content,
      /<style\b[^>]*\bis:global\b/,
      `Forbidden <style is:global> in ${filePath}`,
    )
    assert.doesNotMatch(
      content,
      legacyTagRegex,
      `Forbidden legacy custom HTML tag in ${filePath}`,
    )
    if (!filePath.endsWith(".astro")) continue
    const templateOnly = content
      .replace(/^---[\s\S]*?---/, "")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    assert.doesNotMatch(
      templateOnly,
      /<[a-z][a-z0-9]*-[a-z0-9-]*\b/,
      `Unexpected hyphenated custom HTML element in ${filePath}`,
    )
  }
}

async function assertFontGuards() {
  const fontsCss = await readFile(join(STYLES_DIR, "fonts.css"), "utf8")
  const fontSansBlock = fontsCss.match(/--font-sans:\s*([\s\S]*?);/)?.[1]
  assert.ok(fontSansBlock, "Expected --font-sans declaration in fonts.css")
  const ibmIdx = fontSansBlock.indexOf('"IBM Plex Sans"')
  const mapleIdx = fontSansBlock.indexOf('"MapleMono"')
  assert.ok(ibmIdx !== -1 && mapleIdx !== -1)
  assert.ok(
    ibmIdx < mapleIdx,
    "--font-sans must place IBM Plex Sans before MapleMono",
  )

  const fontDisplayValues = [
    ...fontsCss.matchAll(/font-display:\s*([^;\s]+)\s*;/g),
  ].map((m) => m[1])
  assert.ok(fontDisplayValues.length > 0)
  for (const value of fontDisplayValues) {
    assert.equal(
      value,
      "swap",
      `Expected font-display: swap in fonts.css, got ${value}`,
    )
  }

  const splitFontsSource = await readFile(
    join(REPO_ROOT, "scripts/split-fonts.mjs"),
    "utf8",
  )
  assert.match(splitFontsSource, /fontDisplay:\s*"swap"/)
  assert.doesNotMatch(splitFontsSource, /fontDisplay:\s*"fallback"/)
}

describe("regression guards", () => {
  it("keeps subpost detection as a single source of truth in utils.ts", async () => {
    assert.deepEqual(parseSubpostId("series/part1"), {
      parent: "series",
      slug: "part1",
    })
    assert.equal(parseSubpostId("series"), null)
    assert.equal(parseSubpostId("series/index"), null)
    assert.equal(parseSubpostId("a/b/c"), null)
    assert.equal(parseSubpostId("/part1"), null)
    assert.equal(parseSubpostId("series/"), null)
    assert.equal(parseSubpostId(""), null)

    assert.equal(isSubpost("series/part1"), true)
    assert.equal(isSubpost("series/index"), false)
    assert.equal(isSubpost("series"), false)
    assert.equal(isSubpost("a/b/c"), false)
    assert.equal(subpostSlug("series/part1"), "part1")
    assert.equal(subpostSlug("series/index"), undefined)

    assert.equal(blogIdFromPath("/blog/series/part1"), "series/part1")
    assert.equal(blogIdFromPath("/blog/series/part1/"), "series/part1")
    assert.equal(
      blogIdFromPath("https://www.issacc.top/blog/series/part1/?utm=1#sec"),
      "series/part1",
    )
    assert.equal(blogIdFromPath("/blog/series?ref=home#top"), "series")
    assert.equal(
      blogIdFromPath("/blog/%E4%B8%AD%E6%96%87/part1#hash"),
      "中文/part1",
    )
    assert.equal(blogIdFromPath("/authors/issacc"), null)

    assert.equal(
      blogIdFromFilePath("/repo/src/content/blog/series/index.md"),
      "series",
    )
    assert.equal(
      blogIdFromFilePath("/repo/src/content/blog/series/part1.md"),
      "series/part1",
    )
    assert.equal(
      blogIdFromFilePath("C:\\repo\\src\\content\\blog\\series\\index.md"),
      "series",
    )
    const nestedId = blogIdFromFilePath("/repo/src/content/blog/a/b/c.md")
    assert.equal(nestedId, "a/b/c")
    assert.equal(isSubpost(nestedId ?? ""), false)
    assert.equal(
      blogIdFromFilePath("/repo/src/content/blog/blog/part1.md"),
      "blog/part1",
    )
    assert.equal(
      blogIdFromFilePath("/repo/src/content/blog/blog/index.md"),
      "blog",
    )
    assert.equal(
      blogIdFromFilePath("/repo/src/content/blog/a/blog/c.md"),
      "a/blog/c",
    )
    assert.equal(blogIdFromFilePath("/repo/src/pages/blog/index.astro"), null)

    const consumers = [
      {
        path: "astro.config.ts",
        expectedImports: ["blogIdFromPath", "isSubpost"],
      },
      {
        path: "src/lib/content.ts",
        expectedImports: ["isSubpost", "parseSubpostId"],
      },
      {
        path: "src/lib/heading-namespace.ts",
        expectedImports: ["blogIdFromFilePath", "subpostSlug"],
      },
    ]

    for (const consumer of consumers) {
      const source = await readFile(join(REPO_ROOT, consumer.path), "utf8")
      for (const fnName of consumer.expectedImports) {
        assert.ok(
          source.includes(fnName),
          `${consumer.path} must reuse ${fnName} from utils.ts`,
        )
      }
      assert.equal(
        source.includes('.includes("/")'),
        false,
        `${consumer.path} must not duplicate includes("/") subpost check`,
      )
      assert.equal(
        /\.split\(["']\/["']\)\.length\s*===?\s*2/.test(source),
        false,
        `${consumer.path} must not duplicate split("/").length === 2 check`,
      )
      assert.equal(
        /content\\\/blog\\\/|\/blog\\\/\[/.test(source),
        false,
        `${consumer.path} must not duplicate subpost path regex`,
      )
    }
  })

  it("avoids duplicate series rendering and redundant collection queries", async () => {
    await assertSeriesSourceContracts()

    assertDistExists()
    const { roots, series } = await collectPublishedBlogIds()
    for (const rootId of roots) {
      await assertBuiltSeriesPost(rootId, series.get(rootId) ?? [])
    }
  })

  it("prevents style duplication, sticky redundancy, global leakage, custom tags, and font regressions", async () => {
    const cssFiles = await collectFiles(STYLES_DIR, [".css"])
    let gutterDeclarations = 0
    /** @type {string[]} */
    const gutterFiles = []
    for (const cssFile of cssFiles) {
      const content = await readFile(cssFile, "utf8")
      const matches = content.match(/\bscrollbar-gutter\s*:/g) ?? []
      if (matches.length > 0) {
        gutterDeclarations += matches.length
        gutterFiles.push(cssFile)
      }
    }
    assert.equal(
      gutterDeclarations,
      1,
      `Expected scrollbar-gutter declared once, found ${gutterDeclarations}`,
    )
    assert.deepEqual(gutterFiles, [join(STYLES_DIR, "reset.css")])

    for (const componentPath of [
      "src/components/Sidebar.astro",
      "src/components/TableOfContents.astro",
    ]) {
      const content = await readFile(join(REPO_ROOT, componentPath), "utf8")
      assert.doesNotMatch(
        content,
        /position\s*:\s*sticky/,
        `${componentPath} must not contain redundant position: sticky`,
      )
    }

    await assertNoLegacyTagsOrGlobalStyles()
    await assertFontGuards()
  })

  it("enforces accessibility, zh-CN localization, and robots.txt response contract", async () => {
    /** @param {URL | undefined} site */
    const callRobotsGet = (site) => {
      const context = /** @type {Parameters<typeof getRobotsTxt>[0]} */ (
        /** @type {unknown} */ ({ site })
      )
      return getRobotsTxt(context)
    }

    const okRes = await callRobotsGet(new URL("https://www.issacc.top"))
    assert.equal(okRes.status, 200)
    assert.equal(okRes.headers.get("Content-Type"), "text/plain; charset=utf-8")
    const robotsBody = await okRes.text()
    assert.match(
      robotsBody,
      /Sitemap:\s*https:\/\/www\.issacc\.top\/sitemap-index\.xml/,
    )
    assert.throws(
      () => callRobotsGet(undefined),
      /Astro site configuration is required/,
    )

    assertDistExists()
    const htmlFiles = await collectFiles(DIST_DIR, [".html"])
    const relPaths = htmlFiles.map((filePath) =>
      filePath.slice(DIST_DIR.length + 1).replaceAll("\\", "/"),
    )

    for (const required of [
      "index.html",
      "blog/index.html",
      "authors/index.html",
      "tags/index.html",
      "404.html",
    ]) {
      assert.ok(
        relPaths.includes(required),
        `Missing required page in dist/: ${required}`,
      )
    }
    const tagsIndexHtml = await readFile(
      resolve(DIST_DIR, "tags/index.html"),
      "utf8",
    )
    if (/href="\/tags\/[^"]+"/.test(tagsIndexHtml)) {
      assert.ok(
        relPaths.some((p) => /^tags\/[^/]+\/index\.html$/.test(p)),
        "Expected at least one tag detail page in dist/ when tags exist",
      )
    }
    assert.ok(
      relPaths.some((p) => /^authors\/[^/]+\/index\.html$/.test(p)),
      "Expected at least one author detail page in dist/",
    )
    assert.ok(
      relPaths.some((p) => /^blog\/[^/]+\/index\.html$/.test(p)),
      "Expected at least one blog post page in dist/",
    )

    for (const htmlFile of htmlFiles) {
      const relPath = htmlFile.slice(DIST_DIR.length + 1).replaceAll("\\", "/")
      const html = await readFile(htmlFile, "utf8")
      assertCorePageAccessibility(html, relPath)
      assertTocAccessibility(html, relPath)
      assertAvatarAndSocialLinks(html, relPath)
      assertZhCnLocalization(html, relPath)
      assertUniqueDocumentIds(html, relPath)
    }
  })

  it("loads lxgw-wenkai CSS non-blockingly and serves localized Astro-optimized author avatars", async () => {
    assertDistExists()
    const htmlFiles = await collectFiles(DIST_DIR, [".html"])
    assert.ok(htmlFiles.length > 0, "Expected generated HTML files in dist/")

    let postMetaAvatarCount = 0
    let authorCardAvatarCount = 0

    for (const htmlFile of htmlFiles) {
      const relPath = htmlFile.slice(DIST_DIR.length + 1).replaceAll("\\", "/")
      const html = await readFile(htmlFile, "utf8")

      assertNonBlockingLxgwFontCss(html, relPath)
      assert.doesNotMatch(
        html,
        /https?:\/\/(?:www\.)?gravatar\.com\/avatar\//i,
        `Unexpected external gravatar.com avatar URL in ${relPath}`,
      )
      postMetaAvatarCount += assertPostMetaAvatars(html, relPath)
      authorCardAvatarCount += assertAuthorCardAvatars(html, relPath)
    }

    assert.ok(
      postMetaAvatarCount > 0,
      "Expected at least one verified PostMeta avatar across built pages",
    )
    assert.ok(
      authorCardAvatarCount > 0,
      "Expected at least one verified AuthorCard avatar across built pages",
    )
  })
})

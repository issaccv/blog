import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createSatteriMarkdownProcessor } from "@astrojs/markdown-satteri"

const TESTS_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(TESTS_DIR, "../..")
const LIB_ROOT = join(REPO_ROOT, "src/lib")

// Resolve extensionless relative TypeScript imports used inside src/lib/ when running under Node directly.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (
        !context.parentURL ||
        (!specifier.startsWith("./") && !specifier.startsWith("../"))
      ) {
        throw error
      }
      const parentPath = fileURLToPath(context.parentURL)
      if (!parentPath.startsWith(LIB_ROOT)) {
        throw error
      }
      const baseDir = dirname(parentPath)
      const candidates = [
        resolve(baseDir, `${specifier}.ts`),
        resolve(baseDir, specifier, "index.ts"),
      ]
      for (const candidate of candidates) {
        if (existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context)
        }
      }
      throw error
    }
  },
})

const { calloutDirective } = await import("../../src/lib/callout.ts")
const { blockExpressiveCode, inlineExpressiveCode } = await import(
  "../../src/lib/expressive-code/index.ts"
)
const { externalLinks } = await import("../../src/lib/external-links.ts")
const { headingAnchors } = await import("../../src/lib/heading-anchors.ts")
const { headingNamespace } = await import("../../src/lib/heading-namespace.ts")
const { temmlMath } = await import("../../src/lib/math.ts")

const processor = await createSatteriMarkdownProcessor({
  syntaxHighlight: false,
  features: { directive: true, math: true },
  mdastPlugins: [calloutDirective, inlineExpressiveCode, temmlMath],
  hastPlugins: [
    externalLinks,
    blockExpressiveCode,
    headingNamespace,
    headingAnchors,
  ],
})

describe("markdown pipeline integration", () => {
  it("renders all 5 callout variants, labels, closed state, and passes through unknown directives", async () => {
    const fixture = [
      ":::note",
      "Note body",
      ":::",
      "",
      ":::tip[Custom Tip]",
      "Tip body",
      ":::",
      "",
      ":::warning{closed}",
      "Warning body",
      ":::",
      "",
      ":::caution[Danger Zone]{closed}",
      "Caution body",
      ":::",
      "",
      ":::important",
      "Important body",
      ":::",
      "",
      ":::unknown",
      "Unknown directive body",
      ":::",
      "",
      "Meeting at 12:30 with :plain text.",
    ].join("\n")

    const { code } = await processor.render(fixture)

    for (const variant of ["note", "tip", "warning", "caution", "important"]) {
      assert.ok(
        code.includes(`data-callout="${variant}"`),
        `Missing callout variant: ${variant}`,
      )
    }

    assert.match(code, /<details data-callout="note" open/)
    assert.match(code, /<span>Note<\/span>/)
    assert.match(code, /<span>Tip<span> \(Custom Tip\)<\/span><\/span>/)
    assert.match(code, /<details data-callout="warning">/)
    assert.doesNotMatch(code, /<details data-callout="warning" open/)
    assert.match(code, /<details data-callout="caution">/)
    assert.match(code, /<span>Caution<span> \(Danger Zone\)<\/span><\/span>/)
    assert.match(code, /<details data-callout="important" open/)

    assert.equal(code.includes('data-callout="unknown"'), false)
    assert.ok(code.includes("12:30"))
    assert.ok(code.includes(":plain"))
  })

  it("highlights inline code and block code with shell line numbers hidden", async () => {
    const fixture = [
      "Inline TS `const total = 42{:ts}` and scope `return{:.keyword}` and plain `plainCode`.",
      "",
      "```ts",
      "export function add(a: number, b: number) {",
      "  return a + b",
      "}",
      "```",
      "",
      "```bash",
      "echo 'hello world'",
      "ls -la",
      "```",
    ].join("\n")

    const { code } = await processor.render(fixture)

    assert.match(code, /<code data-ec="" data-language="ts">/)
    assert.match(
      code,
      /<code data-ec=""><span style="--0:[^"]+">return<\/span><\/code>/,
    )
    assert.ok(code.includes("<code>plainCode</code>"))

    const figures = code.match(/<figure class="frame[^"]*">[\s\S]*?<\/figure>/g)
    if (!figures) {
      throw new assert.AssertionError({
        message: "Expected expressive code figures to render",
      })
    }
    assert.equal(figures.length, 2, "Expected two expressive code figures")

    const [tsFigure, bashFigure] = figures
    if (!tsFigure || !bashFigure) {
      throw new assert.AssertionError({
        message: "Expected both TypeScript and Bash expressive code figures",
      })
    }
    assert.ok(tsFigure.includes('data-language="ts"'))
    assert.match(
      tsFigure,
      /class="gutter"/,
      "TypeScript code block should render line numbers",
    )

    assert.ok(bashFigure.includes('data-language="bash"'))
    assert.doesNotMatch(
      bashFigure,
      /class="gutter"/,
      "Bash code block should hide line numbers",
    )
  })

  it("renders inline and display math via Temml without misparsing currency text", async () => {
    const fixture = [
      "Inline math $E = mc^2$ in a sentence.",
      "",
      "$$",
      "\\int_0^1 x^2 \\, dx = \\frac{1}{3}",
      "$$",
      "",
      "The VPS plan costs ($25/y) per server.",
    ].join("\n")

    const { code } = await processor.render(fixture)

    assert.match(code, /<math>[\s\S]*?<mi>E<\/mi>[\s\S]*?<\/math>/)
    assert.match(code, /<math-display><math[^>]*display="block"/)
    assert.ok(
      code.includes("($25/y)"),
      "Currency expression ($25/y) should remain plain text",
    )

    const currencyParagraph = code.match(/<p>The VPS plan costs[\s\S]*?<\/p>/)
    if (!currencyParagraph) {
      throw new assert.AssertionError({
        message: "Currency paragraph should be rendered",
      })
    }
    assert.doesNotMatch(
      currencyParagraph[0],
      /<math/,
      "Currency paragraph must not be parsed as math",
    )
  })

  it("adds target and rel to external links and generates unique heading anchor IDs", async () => {
    const fixture = [
      "Visit [Astro](https://astro.build) or read [Blog](/blog).",
      "",
      "## 中文标题",
      "",
      "## 重复标题",
      "",
      "### 重复标题",
    ].join("\n")

    const { code } = await processor.render(fixture)

    assert.match(
      code,
      /<a href="https:\/\/astro\.build" target="_blank" rel="nofollow noreferrer noopener">Astro<\/a>/,
    )
    assert.match(code, /<a href="\/blog">Blog<\/a>/)
    assert.doesNotMatch(code, /<a href="\/blog"[^>]*target="_blank"/)

    assert.match(
      code,
      /<h2 id="中文标题">中文标题<a data-heading-anchor="" href="#中文标题"/,
    )
    assert.match(
      code,
      /<h2 id="重复标题">重复标题<a data-heading-anchor="" href="#重复标题"/,
    )
    assert.match(
      code,
      /<h3 id="重复标题-1">重复标题<a data-heading-anchor="" href="#重复标题-1"/,
    )

    const subpostFixture = "## 子文章标题\n\n## 子文章标题"
    const subpostResult = await processor.render(subpostFixture, {
      fileURL: new URL("file:///repo/src/content/blog/series/part1.md"),
    })
    assert.match(subpostResult.code, /<h2 id="part1-子文章标题">/)
    assert.match(subpostResult.code, /<h2 id="part1-子文章标题-1">/)
  })
})

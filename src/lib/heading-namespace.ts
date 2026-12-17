import { fileURLToPath } from "node:url"
import GithubSlugger from "github-slugger"
import { defineHastPlugin } from "satteri"
import { plainText } from "./hast-text"
import { blogIdFromFilePath, subpostSlug } from "./utils"

export function headingNamespace() {
  const slugger = new GithubSlugger()
  return defineHastPlugin({
    name: "heading-namespace",
    before() {
      slugger.reset()
    },
    element: {
      filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
      visit(node, ctx) {
        if (!ctx.fileURL) return
        const blogId = blogIdFromFilePath(fileURLToPath(ctx.fileURL))
        const slug = blogId ? subpostSlug(blogId) : undefined
        if (!slug) return
        ctx.setProperty(node, "id", `${slug}-${slugger.slug(plainText(node))}`)
      },
    },
  })
}

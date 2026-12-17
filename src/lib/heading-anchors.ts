import GithubSlugger from "github-slugger"
import { h } from "hastscript"
import { defineHastPlugin } from "satteri"
import { plainText } from "./hast-text"

export function headingAnchors() {
  const slugger = new GithubSlugger()
  return defineHastPlugin({
    name: "heading-anchors",
    before() {
      slugger.reset()
      slugger.slug("main")
    },
    element: {
      filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
      visit(node, ctx) {
        const existing = node.properties.id
        const id =
          typeof existing === "string" && existing
            ? existing
            : slugger.slug(plainText(node))
        if (!id) return
        if (existing !== id) ctx.setProperty(node, "id", id)
        if (node.tagName === "h1") return
        ctx.appendChild(
          node,
          h("a", {
            dataHeadingAnchor: "",
            href: `#${id}`,
            ariaLabel: "本节链接",
          }),
        )
      },
    },
  })
}

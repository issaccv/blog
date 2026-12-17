import type { ElementContent } from "hast"
import { toHtml } from "hast-util-to-html"
import { h } from "hastscript"
import { defineMdastPlugin } from "satteri"
import temml from "temml"

const err = (e: unknown) => (e instanceof Error ? e.message : String(e))

const raw = (value: string): ElementContent =>
  ({ type: "raw", value }) as unknown as ElementContent

export const temmlMath = defineMdastPlugin({
  name: "temml-math",
  inlineMath(node, ctx) {
    try {
      const value = temml.renderToString(node.value, { throwOnError: false })
      return { type: "html", value }
    } catch (error) {
      ctx.report({
        message: `temml-math: failed on \`${node.value}\`: ${err(error)}`,
        node,
        severity: "warning",
      })
      return undefined
    }
  },
  math(node, ctx) {
    try {
      const value = temml.renderToString(node.value, {
        displayMode: true,
        throwOnError: false,
      })
      return {
        type: "html",
        value: toHtml(h("div", { dataMathDisplay: true }, raw(value)), {
          allowDangerousHtml: true,
        }),
      }
    } catch (error) {
      ctx.report({
        message: `temml-math: failed on \`${node.value}\`: ${err(error)}`,
        node,
        severity: "warning",
      })
      return undefined
    }
  },
})

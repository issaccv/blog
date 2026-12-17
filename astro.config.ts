import { satteri } from "@astrojs/markdown-satteri"
import sitemap from "@astrojs/sitemap"
import { defineConfig } from "astro/config"
import { calloutDirective } from "./src/lib/callout"
import {
  blockExpressiveCode,
  inlineExpressiveCode,
} from "./src/lib/expressive-code"
import { externalLinks } from "./src/lib/external-links"
import { headingAnchors } from "./src/lib/heading-anchors"
import { headingNamespace } from "./src/lib/heading-namespace"
import { temmlMath } from "./src/lib/math"
import { blogIdFromPath, isSubpost } from "./src/lib/utils"

export default defineConfig({
  site: "https://www.issacc.top",
  compressHTML: true,
  prefetch: { prefetchAll: true },
  server: {
    port: 1234,
    host: true,
  },
  devToolbar: {
    enabled: false,
  },
  image: {
    service: {
      entrypoint: "astro/assets/services/sharp",
      // Keep generated images consistent without repeating codec options.
      config: {
        jpeg: { mozjpeg: true },
        webp: { effort: 6, alphaQuality: 80 },
        avif: { effort: 4, chromaSubsampling: "4:2:0" },
        png: { compressionLevel: 9 },
      },
    },
  },
  integrations: [
    sitemap({
      filter: (page) => {
        const blogId = blogIdFromPath(page)
        if (blogId && isSubpost(blogId)) return false
        return !/\/authors\/[^/]+\/?$/.test(page) && !page.includes("/tags/")
      },
    }),
  ],
  markdown: {
    syntaxHighlight: false,
    processor: satteri({
      features: { directive: true, math: true },
      mdastPlugins: [calloutDirective, inlineExpressiveCode, temmlMath],
      hastPlugins: [
        externalLinks,
        blockExpressiveCode,
        headingNamespace,
        headingAnchors,
      ],
    }),
  },
})

import type { SvgComponent } from "astro/types"
import Email from "@/assets/icons/email.svg"
import GitHub from "@/assets/icons/github.svg"
import RSS from "@/assets/icons/rss.svg"

export const SITE = {
  title: "issacc Blog",
  description: "Anything about AI, Python and HomeLab",
  locale: "zh-CN",
  dir: "ltr",
  defaultPageImage: "/static/opengraph-image.png",
  defaultPostImage: "/static/1200x630.png",
  featuredPostCount: 3,
} as const

export const NAVIGATION = [
  { href: "/blog", label: "Blog" },
  { href: "/authors", label: "Authors" },
]

export const SOCIALS: { href: string; label: string; icon: SvgComponent }[] = [
  { href: "https://github.com/issaccv", label: "GitHub", icon: GitHub },
  {
    href: "mailto:simple.fowl.qthe+guardmail@mask.me",
    label: "Email",
    icon: Email,
  },
  { href: "/rss.xml", label: "RSS", icon: RSS },
]

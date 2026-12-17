import type { SvgComponent } from "astro/types"
import Email from "@/assets/icons/email.svg"
import GitHub from "@/assets/icons/github.svg"
import RSS from "@/assets/icons/rss.svg"

export const SITE = {
  title: "issacc Blog",
  description: "关于 AI、Python 与 HomeLab 的技术笔记",
  locale: "zh-CN",
  dir: "ltr",
  defaultPageImage: "/static/opengraph-image.png",
  defaultPostImage: "/static/1200x630.png",
  featuredPostCount: 3,
} as const

export const NAVIGATION = [
  { href: "/blog", label: "文章" },
  { href: "/authors", label: "作者" },
]

export const SOCIALS: { href: string; label: string; icon: SvgComponent }[] = [
  { href: "https://github.com/issaccv", label: "GitHub", icon: GitHub },
  {
    href: "mailto:simple.fowl.qthe+guardmail@mask.me",
    label: "邮箱",
    icon: Email,
  },
  { href: "/rss.xml", label: "RSS", icon: RSS },
]

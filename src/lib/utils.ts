export interface SubpostId {
  parent: string
  slug: string
}

export function formatDate(date: Date, locale = "zh-CN"): string {
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date)
}

export function parseSubpostId(id: string): SubpostId | null {
  const parts = id.split("/")
  if (parts.length !== 2) return null
  const [parent, slug] = parts
  if (!parent || !slug || slug === "index") return null
  return { parent, slug }
}

export const isSubpost = (id: string): boolean => parseSubpostId(id) !== null

export const subpostSlug = (id: string): string | undefined =>
  parseSubpostId(id)?.slug

export function blogIdFromPath(pathnameOrUrl: string): string | null {
  let pathname = pathnameOrUrl
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(pathnameOrUrl)) {
    try {
      pathname = new URL(pathnameOrUrl).pathname
    } catch {
      return null
    }
  }
  const clean = pathname.split(/[?#]/)[0] ?? ""
  const normalized = normalizePath(clean)
  const match = /^\/?blog\/(.+)$/.exec(normalized)
  return match?.[1] ?? null
}

export function blogIdFromFilePath(filePath: string): string | null {
  const normalized = filePath.replaceAll("\\", "/")
  const match =
    /(?:^|\/)content\/blog\/(.+)\.md$/.exec(normalized) ??
    /(?:^|.*?\/)blog\/(.+)\.md$/.exec(normalized)
  const rel = match?.[1]
  if (!rel) return null
  const parts = rel.split("/")
  if (parts.length === 2 && parts[0] && parts[1] === "index") {
    return parts[0]
  }
  return rel
}

export const isExternalHttpUrl = (href: string): boolean =>
  /^https?:\/\//.test(href)

export const normalizePath = (pathname: string) => {
  try {
    return decodeURIComponent(pathname).replace(/\/+$/, "")
  } catch {
    return pathname.replace(/\/+$/, "")
  }
}

export const hashId = (hash: string) => decodeURIComponent(hash.slice(1))

export function onScrollRaf(callback: () => void): () => void {
  let rafId = 0
  const onScroll = () => {
    if (rafId !== 0) return
    rafId = requestAnimationFrame(() => {
      rafId = 0
      callback()
    })
  }
  addEventListener("scroll", onScroll, { passive: true })
  return () => {
    removeEventListener("scroll", onScroll)
    if (rafId !== 0) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }
}

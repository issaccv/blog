import { type CollectionEntry, getCollection } from "astro:content"
import { SITE } from "@/consts"
import { isSubpost, parseSubpostId } from "@/lib/utils"

export interface BlogCatalog {
  posts: CollectionEntry<"blog">[]
  subposts: Map<string, CollectionEntry<"blog">[]>
}

export const pageTitle = (title: string) => `${title} | ${SITE.title}`

export async function getBlogCatalog(): Promise<BlogCatalog> {
  const entries = await getCollection("blog", ({ data }) => !data.draft)
  const posts: CollectionEntry<"blog">[] = []
  const subpostEntries: CollectionEntry<"blog">[] = []

  for (const entry of entries) {
    if (isSubpost(entry.id)) {
      subpostEntries.push(entry)
    } else {
      posts.push(entry)
    }
  }

  posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime())
  subpostEntries.sort(
    (a, b) =>
      (a.data.order ?? Infinity) - (b.data.order ?? Infinity) ||
      a.data.date.getTime() - b.data.date.getTime(),
  )

  const subposts = Map.groupBy(
    subpostEntries,
    (post) => parseSubpostId(post.id)?.parent ?? post.id,
  )

  return { posts, subposts }
}

export async function getAuthorMap(): Promise<
  Map<string, CollectionEntry<"authors">>
> {
  const authors = await getCollection("authors")
  return new Map(authors.map((author) => [author.id, author]))
}

export function resolvePostAuthors(
  post: CollectionEntry<"blog">,
  authorMap: ReadonlyMap<string, CollectionEntry<"authors">>,
): CollectionEntry<"authors">[] {
  return post.data.authors.flatMap((ref) => {
    const author = authorMap.get(ref.id)
    return author ? [author] : []
  })
}

export async function getPosts(): Promise<CollectionEntry<"blog">[]> {
  return (await getBlogCatalog()).posts
}

export async function getSubposts(): Promise<
  Map<string, CollectionEntry<"blog">[]>
> {
  return (await getBlogCatalog()).subposts
}

export async function getTags(): Promise<
  Map<string, CollectionEntry<"blog">[]>
> {
  const { posts, subposts } = await getBlogCatalog()
  const tags = new Map<string, CollectionEntry<"blog">[]>()
  for (const post of posts) {
    const chain = [post, ...(subposts.get(post.id) ?? [])]
    for (const tag of new Set(
      chain.flatMap((entry) => entry.data.tags ?? []),
    )) {
      const tagged = tags.get(tag)
      if (tagged) tagged.push(post)
      else tags.set(tag, [post])
    }
  }
  return new Map(
    [...tags].sort(
      ([a, postsA], [b, postsB]) =>
        postsB.length - postsA.length || a.localeCompare(b),
    ),
  )
}

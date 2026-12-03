import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const POSTS_PER_PAGE = 5

export default {
  watch: ['../../.vitepress/data/posts.json'],
  paths() {
    const dir = path.dirname(fileURLToPath(import.meta.url))
    const postsPath = path.resolve(dir, '../../.vitepress/data/posts.json')
    const posts = JSON.parse(fs.readFileSync(postsPath, 'utf8')) as unknown[]

    const totalPages = Math.ceil(posts.length / POSTS_PER_PAGE)
    const entries: Array<{ params: { page: string } }> = []

    for (let page = 2; page <= totalPages; page++) {
      entries.push({ params: { page: String(page) } })
    }

    return entries
  },
}

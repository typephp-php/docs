<template>
    <div class="blog-feed-container">
        <div class="blog-feed">
            <article v-for="post in paginatedPosts" :key="post.url" class="blog-post-card">
                <div class="blog-post-meta">
                    <span :class="['blog-badge', post.badgeClass || 'badge-guide']">
                        {{ post.badge }}
                    </span>
                    <div class="blog-post-info">
                        <time>{{ post.date }}</time>
                        <span class="dot">•</span>
                        <span>{{ post.readTime }}</span>
                    </div>
                </div>

                <h2 class="blog-post-title">
                    <a :href="post.url">{{ post.title }}</a>
                </h2>

                <p class="blog-post-excerpt">
                    {{ post.excerpt }}
                </p>

                <div class="blog-post-footer">
                    <a class="blog-read-more" :href="post.url">Read Article →</a>
                </div>
            </article>
        </div>

        <nav v-if="totalPages > 1" class="blog-pagination" aria-label="Blog pagination">
            <a
                v-if="safePage > 1"
                class="pagination-btn"
                :href="pageUrl(safePage - 1)"
            >
                ← Newer
            </a>
            <span v-else class="pagination-btn disabled" aria-disabled="true">
                ← Newer
            </span>

            <div class="pagination-pages">
                <a
                    v-for="page in totalPages"
                    :key="page"
                    :href="pageUrl(page)"
                    :aria-current="safePage === page ? 'page' : undefined"
                    :class="['page-number', { active: safePage === page }]"
                >
                    {{ page }}
                </a>
            </div>

            <a
                v-if="safePage < totalPages"
                class="pagination-btn"
                :href="pageUrl(safePage + 1)"
            >
                Older →
            </a>
            <span v-else class="pagination-btn disabled" aria-disabled="true">
                Older →
            </span>
        </nav>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import rawPosts from '../../data/posts.json'

export interface BlogPost {
    title: string
    url: string
    date: string
    readTime: string
    badge: string
    badgeClass?: string
    excerpt: string
}

const props = withDefaults(defineProps<{
    currentPage?: number
}>(), {
    currentPage: 1,
})

const posts: BlogPost[] = rawPosts
const POSTS_PER_PAGE = 5

const totalPages = computed(() => Math.max(1, Math.ceil(posts.length / POSTS_PER_PAGE)))

const safePage = computed(() =>
    Math.min(totalPages.value, Math.max(1, Number(props.currentPage) || 1))
)

const paginatedPosts = computed(() => {
    const start = (safePage.value - 1) * POSTS_PER_PAGE
    return posts.slice(start, start + POSTS_PER_PAGE)
})

function pageUrl(page: number): string {
    return page <= 1 ? '/blog/' : `/blog/page/${page}`
}
</script>

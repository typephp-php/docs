<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vitepress'
import rawPosts from '../../data/posts.json'

interface BlogPost {
  title: string
  url: string
  date: string
  readTime: string
  badge: string
}

const posts: BlogPost[] = rawPosts
const route = useRoute()

const currentIndex = computed(() => {
  const normalized = route.path.replace(/\/$/, '').replace(/\.html$/, '')
  if (!normalized.startsWith('/blog/') || normalized === '/blog/index') {
    return -1
  }
  return posts.findIndex((p) => p.url.replace(/\/$/, '') === normalized)
})

const newerPost = computed(() =>
  currentIndex.value > 0 ? posts[currentIndex.value - 1] : null
)

const olderPost = computed(() =>
  currentIndex.value >= 0 && currentIndex.value < posts.length - 1
    ? posts[currentIndex.value + 1]
    : null
)
</script>

<template>
  <nav v-if="currentIndex !== -1" class="tp-blog-footer" aria-label="Article navigation">
    <div class="tp-blog-pager">
      <a v-if="newerPost" :href="newerPost.url" class="tp-pager-card">
        <span class="tp-pager-dir">← Newer Article</span>
        <span class="tp-pager-title">{{ newerPost.title }}</span>
        <span class="tp-pager-meta">{{ newerPost.date }} · {{ newerPost.readTime }}</span>
      </a>
      <div v-else class="tp-pager-spacer"></div>

      <a v-if="olderPost" :href="olderPost.url" class="tp-pager-card align-right">
        <span class="tp-pager-dir">Older Article →</span>
        <span class="tp-pager-title">{{ olderPost.title }}</span>
        <span class="tp-pager-meta">{{ olderPost.date }} · {{ olderPost.readTime }}</span>
      </a>
    </div>
  </nav>
</template>

<style scoped>
.tp-blog-footer {
  margin-top: 48px;
  padding-top: 28px;
  border-top: 1px solid var(--vp-c-divider);
}

.tp-blog-pager {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.tp-pager-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px 18px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  text-decoration: none !important;
  transition: border-color 0.18s ease, transform 0.18s ease;
}

.tp-pager-card:hover {
  border-color: var(--vp-c-brand-1);
  transform: translateY(-2px);
}

.tp-pager-card.align-right {
  text-align: right;
  align-items: flex-end;
}

.tp-pager-dir {
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--vp-c-brand-1);
}

.tp-pager-title {
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--vp-c-text-1);
}

.tp-pager-meta {
  font-size: 12px;
  color: var(--vp-c-text-3);
}

@media (max-width: 640px) {
  .tp-blog-pager {
    grid-template-columns: minmax(0, 1fr);
  }

  .tp-pager-spacer {
    display: none;
  }

  .tp-pager-card.align-right {
    text-align: left;
    align-items: flex-start;
  }
}
</style>

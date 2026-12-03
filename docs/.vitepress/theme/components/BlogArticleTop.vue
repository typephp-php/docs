<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vitepress'

const route = useRoute()
const progress = ref(0)

const isBlogArticle = computed(() => {
  const path = route.path.replace(/\/$/, '').replace(/\.html$/, '')
  return (
    path.startsWith('/blog/') &&
    path !== '/blog' &&
    path !== '/blog/index' &&
    !path.startsWith('/blog/page/')
  )
})

function updateProgress() {
  if (typeof window === 'undefined' || !isBlogArticle.value) {
    progress.value = 0
    return
  }

  const scrollTop = window.scrollY || document.documentElement.scrollTop || 0
  const docHeight = document.documentElement.scrollHeight - window.innerHeight
  progress.value = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0
}

onMounted(() => {
  updateProgress()
  window.addEventListener('scroll', updateProgress, { passive: true })
  window.addEventListener('resize', updateProgress, { passive: true })
})

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', updateProgress)
    window.removeEventListener('resize', updateProgress)
  }
})

watch(
  () => route.path,
  () => {
    progress.value = 0
    nextTick(updateProgress)
  }
)
</script>

<template>
  <template v-if="isBlogArticle">
    <ClientOnly>
      <Teleport to="body">
        <div
          v-show="progress > 0"
          class="tp-read-progress-track"
          aria-hidden="true"
        >
          <div
            class="tp-read-progress-bar"
            :style="{ transform: `scaleX(${progress / 100})` }"
          ></div>
        </div>
      </Teleport>
    </ClientOnly>

    <div class="tp-blog-topbar">
      <a href="/blog/" class="tp-blog-back">
        ← All Articles
      </a>
      <a href="/playground" class="tp-blog-playground-pill">
        Try PHP 8.5 Playground ↗
      </a>
    </div>
  </template>
</template>

<style>
.tp-read-progress-track {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  width: 100%;
  height: 3px;
  z-index: 9999;
  background: transparent;
  pointer-events: none;
}

.tp-read-progress-bar {
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background: var(--vp-c-brand-1);
  will-change: transform;
}
</style>

<style scoped>
.tp-blog-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--vp-c-divider);
}

.tp-blog-back {
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-text-2) !important;
  text-decoration: none !important;
  transition: color 0.15s ease;
}

.tp-blog-back:hover {
  color: var(--vp-c-brand-1) !important;
}

.tp-blog-playground-pill {
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 999px;
  color: var(--vp-c-brand-1) !important;
  background: var(--vp-c-brand-soft);
  border: 1px solid rgba(56, 189, 248, 0.25);
  text-decoration: none !important;
  transition: border-color 0.15s ease;
}

.tp-blog-playground-pill:hover {
  border-color: var(--vp-c-brand-1);
}
</style>

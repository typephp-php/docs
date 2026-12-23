<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vitepress'

const route = useRoute()
const isLang = computed(() => route.path === '/lang' || route.path.startsWith('/lang/'))
const repo = computed(() => (isLang.value ? 'typephp-php/lang' : 'typephp-php/typephp'))
const version = ref<string>('v0.15.0')

async function loadVersion(targetRepo: string, langMode: boolean) {
  const cacheKey = langMode ? 'typephp_lang_latest_release' : 'typephp_latest_release'
  version.value = langMode ? 'v0.1' : 'v0.15.0'
  const cached = sessionStorage.getItem(cacheKey)
  if (cached) {
    version.value = cached
    return
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${targetRepo}/releases/latest`)
    if (res.ok) {
      const data = await res.json()
      if (data?.tag_name && typeof data.tag_name === 'string') {
        version.value = data.tag_name
        sessionStorage.setItem(cacheKey, data.tag_name)
      }
    }
  } catch {}
}

watch(repo, (nextRepo) => {
  if (typeof window !== 'undefined') loadVersion(nextRepo, isLang.value)
}, { immediate: true })
</script>
<template>
  <a
    class="tp-version-pill"
    :href="`https://github.com/${repo}/releases`"
    target="_blank"
    rel="noopener noreferrer"
    :title="`View ${repo} releases on GitHub`"
  >
    {{ version }}
  </a>
</template>

<style scoped>
.tp-version-pill {
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  padding: 2px 7px;
  font-family: var(--vp-font-family-mono);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  border: 1px solid rgba(56, 189, 248, 0.25);
  border-radius: 999px;
  text-decoration: none;
  flex-shrink: 0;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.tp-version-pill:hover {
  border-color: var(--vp-c-brand-1);
}

@media (max-width: 640px) {
  .tp-version-pill {
    display: none;
  }
}
</style>

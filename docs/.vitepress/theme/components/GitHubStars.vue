<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vitepress'

const route = useRoute()
const isLang = computed(() => route.path === '/lang' || route.path.startsWith('/lang/'))
const repo = computed(() => (isLang.value ? 'typephp-php/lang' : 'typephp-php/typephp'))
const stars = ref<string | number>('16')

async function loadStars(targetRepo: string, langMode: boolean) {
    const cacheKey = langMode ? 'typephp_lang_stars' : 'typephp_stars'
    stars.value = langMode ? '0' : '16'
    const cached = sessionStorage.getItem(cacheKey)
    if (cached) {
        stars.value = cached
        return
    }

    try {
        const res = await fetch(`https://api.github.com/repos/${targetRepo}`)
        if (res.ok) {
            const data = await res.json()
            const count = data.stargazers_count
            const formatted = count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count
            stars.value = formatted
            sessionStorage.setItem(cacheKey, String(formatted))
        }
    } catch (e) {

    }
}

watch(repo, (nextRepo) => {
    if (typeof window !== 'undefined') loadStars(nextRepo, isLang.value)
}, { immediate: true })
</script>

<template>
    <a class="github-star-btn" :href="`https://github.com/${repo}`" target="_blank" rel="noopener noreferrer"
        :title="`Star ${repo} on GitHub`">
        <svg class="github-icon" viewBox="0 0 16 16" width="16" height="16" fill="currentColor">
            <path
                d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.012 8.012 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
        </svg>

        <svg class="star-icon" viewBox="0 0 16 16" width="13" height="13" fill="currentColor">
            <path
                d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.75.75 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25z" />
        </svg>

        <span class="star-count">{{ stars }}</span>
    </a>
</template>

<style scoped>
.github-star-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    color: var(--vp-c-text-1);
    background-color: var(--vp-c-bg-mute);
    border: 1px solid var(--vp-c-divider);
    border-radius: 20px;
    text-decoration: none;
    transition: all 0.25s ease;
    margin-left: 12px;
    flex-shrink: 0;
}

.github-star-btn:hover {
    border-color: var(--vp-c-brand-1);
    color: var(--vp-c-brand-1);
}

.github-icon {
    color: var(--vp-c-text-1);
}

.star-icon {
    color: #e3b341;
}

.star-count {
    background: var(--vp-c-bg-soft);
    border: 1px solid var(--vp-c-divider);
    border-radius: 10px;
    padding: 1px 7px;
    font-size: 11px;
    font-weight: 700;
    color: var(--vp-c-text-2);
}

@media (max-width: 768px) {
    .github-star-btn {
        margin-left: 6px;
        padding: 4px 8px;
    }

    .star-count {
        display: none;
    }
}

@media (max-width: 360px) {
    .github-star-btn {
        display: none;
    }
}
</style>
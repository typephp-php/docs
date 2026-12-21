<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vitepress';
import { isLangRoute } from '../utils/lang-nav';

const route = useRoute();
const issuesUrl = computed(() =>
  isLangRoute(route.path)
    ? 'https://github.com/typephp-php/lang/issues'
    : 'https://github.com/typephp-php/typephp/issues'
);
</script>

<template>
  <div class="tp-aside-links">
    <a href="/playground" class="tp-aside-link">
      <span>Open Playground</span>
      <span class="tp-aside-arrow" aria-hidden="true">↗</span>
    </a>
    <a
      :href="issuesUrl"
      target="_blank"
      rel="noopener noreferrer"
      class="tp-aside-link"
    >
      <span>Report an Issue</span>
      <span class="tp-aside-arrow" aria-hidden="true">↗</span>
    </a>
    <a
      href="https://github.com/sponsors/rcalicdan"
      target="_blank"
      rel="noopener noreferrer"
      class="tp-aside-link"
    >
      <span>Sponsor TypePHP</span>
      <span class="tp-aside-arrow" aria-hidden="true">↗</span>
    </a>
  </div>
</template>

<style scoped>
.tp-aside-links {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--vp-c-divider);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tp-aside-link {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--vp-c-text-2) !important;
  text-decoration: none !important;
  padding: 2px 0;
  transition: color 0.15s ease;
}

.tp-aside-link:hover {
  color: var(--vp-c-brand-1) !important;
}

.tp-aside-arrow {
  font-size: 11px;
  color: var(--vp-c-text-3);
  transition: transform 0.15s ease, color 0.15s ease;
}

.tp-aside-link:hover .tp-aside-arrow {
  color: var(--vp-c-brand-1);
  transform: translate(1px, -1px);
}
</style>

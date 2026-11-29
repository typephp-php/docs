<script setup lang="ts">
import { ref, onMounted } from 'vue'

const version = ref<string>('v0.14')

onMounted(async () => {
  const cached = sessionStorage.getItem('typephp_latest_release')
  if (cached) {
    version.value = cached
    return
  }

  try {
    const res = await fetch('https://api.github.com/repos/typephp-php/typephp/releases/latest')
    if (res.ok) {
      const data = await res.json()
      if (data?.tag_name && typeof data.tag_name === 'string') {
        version.value = data.tag_name
        sessionStorage.setItem('typephp_latest_release', data.tag_name)
      }
    }
  } catch {
    // Keep default fallback tag
  }
})
</script>

<template>
  <a
    class="tp-version-pill"
    href="https://github.com/typephp-php/typephp/releases"
    target="_blank"
    rel="noopener noreferrer"
    title="View TypePHP releases on GitHub"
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

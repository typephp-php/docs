<script setup lang="ts">
import { computed } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import {
  LANG_NAV_ITEMS,
  isLangRoute,
  isNavLinkActive,
  type CustomNavItem,
} from '../utils/lang-nav';

const route = useRoute();
const { theme } = useData();

const items = computed<CustomNavItem[]>(() => {
  if (isLangRoute(route.path)) {
    return LANG_NAV_ITEMS;
  }

  const nav = (theme.value.nav ?? []) as CustomNavItem[];
  return nav.filter((item) => Boolean(item && item.link));
});
</script>

<template>
  <nav v-if="items.length" aria-labelledby="main-nav-aria-label" class="VPNavBarMenu">
    <span id="main-nav-aria-label" class="visually-hidden">Main Navigation</span>
    <a
      v-for="item in items"
      :key="`${item.text}:${item.link}`"
      :href="withBase(item.link)"
      :class="['VPLink', 'link', 'VPNavBarMenuLink', { active: isNavLinkActive(route.path, item) }]"
    >
      <span>{{ item.text }}</span>
    </a>
  </nav>
</template>

<style scoped>
.VPNavBarMenu {
  display: none;
}

@media (min-width: 768px) {
  .VPNavBarMenu {
    display: flex;
  }
}

.VPNavBarMenuLink {
  display: flex;
  align-items: center;
  padding: 0 12px;
  line-height: var(--vp-nav-height);
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  transition: color 0.25s;
  white-space: nowrap;
  text-decoration: none;
}

.VPNavBarMenuLink.active {
  color: var(--vp-c-brand-1);
}

.VPNavBarMenuLink:hover {
  color: var(--vp-c-brand-1);
}

@media (min-width: 768px) and (max-width: 960px) {
  .VPNavBarMenuLink {
    padding: 0 8px;
    font-size: 13px;
  }
}
</style>

<script setup lang="ts">
import { computed, inject } from 'vue';
import { useData, useRoute, withBase } from 'vitepress';
import {
  LANG_NAV_ITEMS,
  isLangRoute,
  isNavLinkActive,
  type CustomNavItem,
} from '../utils/lang-nav';

const route = useRoute();
const { theme } = useData();
const closeScreen = inject<() => void>('close-screen', () => {});

const items = computed<CustomNavItem[]>(() => {
  if (isLangRoute(route.path)) {
    return LANG_NAV_ITEMS;
  }

  const nav = (theme.value.nav ?? []) as CustomNavItem[];
  return nav.filter((item) => Boolean(item && item.link));
});
</script>

<template>
  <nav v-if="items.length" class="VPNavScreenMenu">
    <div
      v-for="item in items"
      :key="`${item.text}:${item.link}`"
      class="VPNavScreenMenuLink"
    >
      <a
        :href="withBase(item.link)"
        :class="['VPLink', 'link', { active: isNavLinkActive(route.path, item) }]"
        @click="closeScreen()"
      >
        {{ item.text }}
      </a>
    </div>
  </nav>
</template>

<style scoped>
.VPNavScreenMenuLink .link {
  display: block;
  border-bottom: 1px solid var(--vp-c-divider);
  padding: 12px 0 11px;
  line-height: 24px;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  transition: border-color 0.25s, color 0.25s;
  text-decoration: none;
}

.VPNavScreenMenuLink .link:hover,
.VPNavScreenMenuLink .link.active {
  color: var(--vp-c-brand-1);
}
</style>

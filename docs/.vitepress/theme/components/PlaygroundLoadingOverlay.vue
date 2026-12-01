<template>
  <transition name="fade">
    <div v-if="!isReady && !initError" class="editor-loading-overlay">
      <div class="loading-card">
        <div class="loading-top">
          <div class="loading-title-group">
            <span class="loading-spinner"></span>
            <span class="loading-title">Initializing PHP 8.5 WebAssembly</span>
          </div>
          <span class="loading-percent">{{ clampedProgress }}%</span>
        </div>

        <div
          class="loading-track"
          role="progressbar"
          :aria-valuenow="clampedProgress"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div class="loading-fill" :style="{ width: `${clampedProgress}%` }"></div>
        </div>

        <div class="loading-meta">
          <span class="loading-status">{{ status }}</span>
          <span class="loading-note">First-time browser setup</span>
        </div>
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  isReady: boolean;
  initError: boolean;
  status: string;
  progress?: number;
}>(), {
  progress: 0,
});

const clampedProgress = computed(() =>
  Math.max(0, Math.min(100, Math.round(props.progress || 0)))
);
</script>

<style scoped>
.editor-loading-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(5px);
  pointer-events: all;
}

.loading-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(380px, 100%);
  padding: 18px 20px;
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
}

.loading-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.loading-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.loading-spinner {
  width: 16px;
  height: 16px;
  border: 2px solid var(--vp-c-brand-soft, rgba(56, 189, 248, 0.2));
  border-top-color: var(--vp-c-brand-1);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
  flex-shrink: 0;
}

.loading-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.loading-percent {
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  flex-shrink: 0;
}

.loading-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--vp-c-bg-mute);
  overflow: hidden;
}

.loading-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--vp-c-brand-1);
  transition: width 0.14s ease-out;
}

.loading-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.loading-status {
  font-size: 11px;
  color: var(--vp-c-text-2);
  font-family: var(--vp-font-family-mono);
}

.loading-note {
  font-size: 10.5px;
  color: var(--vp-c-text-3);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>

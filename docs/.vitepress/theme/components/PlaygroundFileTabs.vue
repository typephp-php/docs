<template>
  <div class="file-tabs-bar" role="tablist" aria-label="Workspace files">
    <button
      v-if="canScrollLeft"
      type="button"
      class="file-tabs-nav prev"
      title="Scroll file tabs left"
      aria-label="Scroll file tabs left"
      @click="scrollTabs(-1)"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
        <polyline points="15 18 9 12 15 6" />
      </svg>
    </button>

    <div
      ref="scrollRef"
      class="file-tabs-scroll"
      @scroll="updateScrollState"
      @wheel="onTabsWheel"
    >
      <div
        v-for="fileName in fileNames"
        :key="fileName"
        :data-file="fileName"
        role="tab"
        :aria-selected="activeFile === fileName"
        :draggable="editingFile !== fileName"
        :class="[
          'file-tab',
          {
            active: activeFile === fileName,
            entry: fileName === entryFile,
            dragging: draggedFile === fileName,
            'drop-before': dropTarget === fileName && dropSide === 'before',
            'drop-after': dropTarget === fileName && dropSide === 'after',
          }
        ]"
        @click="$emit('select', fileName)"
        @dblclick="startRename(fileName)"
        @dragstart="onDragStart($event, fileName)"
        @dragover="onDragOver($event, fileName)"
        @dragleave="onDragLeave(fileName)"
        @drop="onDrop($event, fileName)"
        @dragend="resetDragState"
      >
        <span :class="['file-kind-dot', getFileKind(fileName)]"></span>

        <input
          v-if="editingFile === fileName"
          ref="renameInputRef"
          v-model="renameDraft"
          type="text"
          class="file-rename-input"
          @click.stop
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="cancelRename"
          @blur="commitRename"
        />
        <span v-else class="file-tab-name" :title="fileName === entryFile ? 'Entry point (first runnable tab) · Drag to reorder · Double-click to rename' : 'Drag to reorder · Double-click to rename'">
          {{ fileName }}
        </span>

        <span v-if="fileName === entryFile" class="file-tag main">main</span>
        <span v-if="isTphpFile(fileName)" class="file-tag tphp">tphp</span>
        <span v-else-if="isStubFile(fileName)" class="file-tag stub">stub</span>
        <span v-else-if="isVendorFile(fileName)" class="file-tag vendor">vendor</span>

        <button
          v-if="canDelete(fileName) && editingFile !== fileName"
          type="button"
          class="file-close-btn"
          title="Delete file"
          aria-label="Delete file"
          @click.stop="$emit('delete', fileName)"
        >
          &times;
        </button>
      </div>

      <button
        type="button"
        class="add-file-btn"
        title="Add new .tphp, .php, or .stub file"
        @click="$emit('add')"
      >
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
        <span class="add-file-label">New File</span>
      </button>
    </div>

    <button
      v-if="canScrollRight"
      type="button"
      class="file-tabs-nav next"
      title="Scroll file tabs right"
      aria-label="Scroll file tabs right"
      @click="scrollTabs(1)"
    >
      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, nextTick, watch, onMounted, onUnmounted } from 'vue';

const props = withDefaults(defineProps<{
  fileNames: string[];
  activeFile: string;
  entryFile?: string;
}>(), {
  entryFile: 'index.php',
});

const emit = defineEmits<{
  (e: 'select', fileName: string): void;
  (e: 'add'): void;
  (e: 'delete', fileName: string): void;
  (e: 'rename', oldName: string, newName: string): void;
  (e: 'reorder', newOrder: string[]): void;
}>();

const editingFile = ref<string | null>(null);
const renameDraft = ref<string>('');
const renameInputRef = ref<HTMLInputElement[] | null>(null);

const draggedFile = ref<string | null>(null);
const dropTarget = ref<string | null>(null);
const dropSide = ref<'before' | 'after' | null>(null);

const scrollRef = ref<HTMLDivElement | null>(null);
const canScrollLeft = ref(false);
const canScrollRight = ref(false);
let resizeObserver: ResizeObserver | null = null;

function updateScrollState() {
  const el = scrollRef.value;
  if (!el) {
    canScrollLeft.value = false;
    canScrollRight.value = false;
    return;
  }
  canScrollLeft.value = el.scrollLeft > 2;
  canScrollRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
}

function scrollTabIntoView(container: HTMLElement, tabEl: HTMLElement) {
  const cRect = container.getBoundingClientRect();
  const tRect = tabEl.getBoundingClientRect();
  if (tRect.left < cRect.left) {
    container.scrollBy({ left: tRect.left - cRect.left - 8, behavior: 'smooth' });
  } else if (tRect.right > cRect.right) {
    container.scrollBy({ left: tRect.right - cRect.right + 8, behavior: 'smooth' });
  }
}

function scrollTabs(direction: -1 | 1) {
  const el = scrollRef.value;
  if (!el) return;
  const step = Math.max(160, Math.round(el.clientWidth * 0.6));
  el.scrollBy({ left: direction * step, behavior: 'smooth' });
}

function onTabsWheel(e: WheelEvent) {
  const el = scrollRef.value;
  if (!el || el.scrollWidth <= el.clientWidth + 2) return;
  const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (delta === 0) return;
  e.preventDefault();
  el.scrollLeft += delta;
  updateScrollState();
}

watch(() => props.fileNames, () => nextTick(updateScrollState), { deep: true });
watch(() => props.activeFile, (active) => {
  nextTick(() => {
    const el = scrollRef.value;
    if (!el) return;
    for (const tab of el.querySelectorAll<HTMLElement>('.file-tab')) {
      if (tab.dataset.file === active) {
        scrollTabIntoView(el, tab);
        break;
      }
    }
    updateScrollState();
  });
});

onMounted(() => {
  nextTick(updateScrollState);
  window.addEventListener('resize', updateScrollState);
  if (scrollRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(scrollRef.value);
  }
});

onUnmounted(() => {
  window.removeEventListener('resize', updateScrollState);
  resizeObserver?.disconnect();
  resizeObserver = null;
});

const isRunnableFile = (name: string) =>
  !name.endsWith('.stub') && !name.endsWith('.stub.php') && !name.startsWith('vendor/');

const canDelete = (name: string): boolean => {
  if (props.fileNames.length <= 1) return false;
  if (!isRunnableFile(name)) return true;
  return props.fileNames.some((n) => n !== name && isRunnableFile(n));
};

function isStubFile(name: string): boolean {
  return name.endsWith('.stub') || name.endsWith('.stub.php');
}

function isVendorFile(name: string): boolean {
  return name.startsWith('vendor/');
}

function isTphpFile(name: string): boolean {
  return name.toLowerCase().endsWith('.tphp');
}
function getFileKind(name: string): string {
  if (name === props.entryFile) return 'entry';
  if (isStubFile(name)) return 'stub';
  if (isVendorFile(name)) return 'vendor';
  if (isTphpFile(name)) return 'tphp';
  return 'php';
}

function onDragStart(event: DragEvent, fileName: string) {
  if (editingFile.value === fileName) {
    event.preventDefault();
    return;
  }
  draggedFile.value = fileName;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', fileName);
  }
}

function onDragOver(event: DragEvent, targetFile: string) {
  if (!draggedFile.value || draggedFile.value === targetFile) return;
  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move';
  }

  const el = event.currentTarget as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const isLeftHalf = event.clientX < rect.left + rect.width / 2;
  dropTarget.value = targetFile;
  dropSide.value = isLeftHalf ? 'before' : 'after';
}

function onDragLeave(targetFile: string) {
  if (dropTarget.value === targetFile) {
    dropTarget.value = null;
    dropSide.value = null;
  }
}

function onDrop(event: DragEvent, targetFile: string) {
  event.preventDefault();
  const dragged = draggedFile.value;
  const side = dropSide.value;
  resetDragState();

  if (!dragged || dragged === targetFile || !side) {
    return;
  }

  const without = props.fileNames.filter((n) => n !== dragged);
  const targetIdx = without.indexOf(targetFile);
  if (targetIdx === -1) return;

  let insertIdx = side === 'before' ? targetIdx : targetIdx + 1;
  without.splice(insertIdx, 0, dragged);

  emit('reorder', without);
}

function resetDragState() {
  draggedFile.value = null;
  dropTarget.value = null;
  dropSide.value = null;
}

function startRename(fileName: string) {
  editingFile.value = fileName;
  renameDraft.value = fileName;
  nextTick(() => {
    const input = renameInputRef.value?.[0];
    if (input) {
      input.focus();
      const dotIdx = fileName.lastIndexOf('.');
      input.setSelectionRange(0, dotIdx > 0 ? dotIdx : fileName.length);
    }
  });
}

function commitRename() {
  const oldName = editingFile.value;
  if (!oldName) return;
  editingFile.value = null;

  let next = renameDraft.value
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.\.\//g, '')
    .replace(/\/+/g, '/');

  if (!next || next === oldName) return;
  if (!next.endsWith('.php') && !next.endsWith('.tphp') && !next.endsWith('.stub')) {
    next += oldName.toLowerCase().endsWith('.tphp') ? '.tphp' : '.php';
  }
  if (props.fileNames.includes(next)) return;

  emit('rename', oldName, next);
}

function cancelRename() {
  editingFile.value = null;
}

defineExpose({ startRename });
</script>

<style scoped>
.file-tabs-bar {
  display: flex;
  align-items: stretch;
  height: 38px;
  min-height: 38px;
  box-sizing: border-box;
  background: var(--vp-c-bg-mute);
  border-bottom: 1px solid var(--vp-c-divider);
  padding: 0 8px;
  flex-shrink: 0;
  overflow: hidden;
}

.file-tabs-scroll {
  display: flex;
  align-items: stretch;
  gap: 2px;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  flex: 1 1 auto;
  min-width: 0;
  width: 100%;
}

.file-tabs-nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  align-self: stretch;
  width: 26px;
  padding: 0;
  border: none;
  background: var(--vp-c-bg-mute);
  color: var(--vp-c-text-2);
  cursor: pointer;
  flex-shrink: 0;
  z-index: 2;
  transition: color 0.15s ease, background-color 0.15s ease;
}

.file-tabs-nav.prev {
  border-right: 1px solid var(--vp-c-divider);
  box-shadow: 4px 0 8px -4px rgba(0, 0, 0, 0.18);
}

.file-tabs-nav.next {
  border-left: 1px solid var(--vp-c-divider);
  box-shadow: -4px 0 8px -4px rgba(0, 0, 0, 0.18);
}

@media (hover: hover) {
  .file-tabs-nav:hover {
    color: var(--vp-c-brand-1);
    background: var(--vp-c-bg-soft);
  }
}

@media (max-width: 640px) {
  .file-tabs-nav {
    width: 30px;
  }
}

.file-tabs-scroll::-webkit-scrollbar {
  display: none;
}

.file-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--vp-c-text-2);
  background: transparent;
  border-right: 1px solid var(--vp-c-divider);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 0.15s ease, background-color 0.15s ease, opacity 0.15s ease;
}

.file-tab:not(.entry) {
  cursor: grab;
}

.file-tab:not(.entry):active {
  cursor: grabbing;
}

.file-tab:hover {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
}

.file-tab.active {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg);
  font-weight: 600;
  box-shadow: inset 0 2px 0 var(--vp-c-brand-1);
}

.file-tab.dragging {
  opacity: 0.45;
}

.file-tab.drop-before::before,
.file-tab.drop-after::after {
  content: '';
  position: absolute;
  top: 4px;
  bottom: 4px;
  width: 2px;
  border-radius: 2px;
  background: var(--vp-c-brand-1);
  pointer-events: none;
}

.file-tab.drop-before::before {
  left: -1px;
}

.file-tab.drop-after::after {
  right: -1px;
}

.file-kind-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}

.file-kind-dot.entry {
  background: var(--vp-c-brand-1);
}

.file-kind-dot.php {
  background: #818cf8;
}

.file-kind-dot.tphp {
  background: #06b6d4;
}

.file-kind-dot.stub {
  background: #a855f7;
}

.file-kind-dot.vendor {
  background: #64748b;
}

.file-tag {
  font-size: 9.5px;
  font-weight: 700;
  text-transform: uppercase;
  padding: 1px 4px;
  border-radius: 3px;
}

.file-tag.main {
  background: rgba(16, 185, 129, 0.14);
  color: #10b981;
}

.file-tag.tphp {
  background: rgba(6, 182, 212, 0.15);
  color: #06b6d4;
}

.file-tag.stub {
  background: rgba(168, 85, 247, 0.15);
  color: #a855f7;
}

.file-tag.vendor {
  background: rgba(100, 116, 139, 0.18);
  color: var(--vp-c-text-3);
}

.file-rename-input {
  width: 130px;
  padding: 1px 5px;
  font-family: var(--vp-font-family-mono);
  font-size: 11.5px;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-brand-1);
  border-radius: 4px;
  outline: none;
}

.file-close-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  margin-left: 2px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--vp-c-text-3);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}

.file-close-btn:hover {
  background: var(--vp-c-bg-mute);
  color: #ef4444;
}

.add-file-btn {
  display: inline-flex;
  align-items: center;
  align-self: center;
  gap: 4px;
  height: 24px;
  margin-left: 6px;
  padding: 0 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg);
  border: 1px solid var(--vp-c-divider);
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
  transition: all 0.15s ease;
}

.add-file-btn:hover {
  color: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
}

@media (max-width: 640px) {
  .add-file-label {
    display: none;
  }

  .add-file-btn {
    padding: 0 6px;
  }
}
</style>

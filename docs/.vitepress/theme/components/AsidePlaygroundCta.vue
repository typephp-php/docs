<template>
  <div class="tp-aside-card">
    <div class="tp-aside-badge">
      <span class="tp-aside-dot"></span>
      <span>PHP 8.5 WASM</span>
    </div>
    <p class="tp-aside-title">Try it in the Playground</p>
    <p class="tp-aside-desc">
      Run reified generics, tweak engine config, and inspect AST bytecode live in your browser.
    </p>
    <a href="/playground" class="tp-aside-btn">
      Open Playground →
    </a>
    <a
      href="https://github.com/sponsors/rcalicdan"
      target="_blank"
      rel="noopener noreferrer"
      class="tp-aside-sponsor"
    >
      Sponsor TypePHP ↗
    </a>
  </div>
</template>

<style scoped>
.tp-aside-card {
  margin-top: 24px;
  padding: 14px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background:
    radial-gradient(ellipse 90% 70% at 100% 0%, var(--vp-c-brand-soft), transparent 70%),
    var(--vp-c-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tp-aside-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--vp-font-family-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--vp-c-brand-1);
}

.tp-aside-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 6px rgba(16, 185, 129, 0.7);
}

.tp-aside-title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--vp-c-text-1);
  line-height: 1.3;
}

.tp-aside-desc {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.tp-aside-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 4px;
  padding: 7px 12px;
  font-size: 12px;
  font-weight: 600;
  border-radius: 7px;
  background: #0284c7;
  color: #ffffff !important;
  text-decoration: none !important;
  transition: background-color 0.15s ease, transform 0.15s ease;
}

.tp-aside-btn:hover {
  background: #0ea5e9;
  transform: translateY(-1px);
}

.tp-aside-sponsor {
  text-align: center;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--vp-c-text-3) !important;
  text-decoration: none !important;
  padding-top: 2px;
  transition: color 0.15s ease;
}

.tp-aside-sponsor:hover {
  color: var(--vp-c-brand-1) !important;
}
</style>

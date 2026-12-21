export interface CustomNavItem {
  text: string;
  link: string;
  activeMatch?: string;
}

export const LANG_NAV_ITEMS: CustomNavItem[] = [
  {
    text: '← TypePHP',
    link: '/',
  },
  {
    text: 'Overview',
    link: '/lang/',
    activeMatch: '^/lang/?$',
  },
  {
    text: 'Docs',
    link: '/lang/docs/getting-started/installation',
    activeMatch: '^/lang/docs/(?!faq(?:/|$)|toolchain/cli-and-builds(?:/|$))',
  },
  {
    text: 'CLI',
    link: '/lang/docs/toolchain/cli-and-builds',
    activeMatch: '^/lang/docs/toolchain/cli-and-builds(?:/|$)',
  },
  {
    text: 'FAQ',
    link: '/lang/docs/faq',
    activeMatch: '^/lang/docs/faq(?:/|$)',
  },
  {
    text: 'Playground',
    link: '/playground',
    activeMatch: '^/playground',
  },
  {
    text: 'Blog',
    link: '/blog/',
    activeMatch: '^/blog(?:/|$)',
  },
];

export function isLangRoute(routePath: string): boolean {
  const normalized = routePath.replace(/\.html$/, '');
  return normalized === '/lang' || normalized.startsWith('/lang/');
}

export function isNavLinkActive(routePath: string, item: CustomNavItem): boolean {
  const current = routePath.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  const target = item.link.replace(/\.html$/, '').replace(/\/+$/, '') || '/';

  if (item.activeMatch) {
    return new RegExp(item.activeMatch).test(routePath.replace(/\.html$/, ''));
  }

  // Keep "← TypePHP" unhighlighted while browsing inside /lang/*
  if (target === '/' && isLangRoute(routePath)) {
    return false;
  }

  return current === target;
}

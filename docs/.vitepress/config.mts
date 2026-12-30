import { defineConfig, type HeadConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { highlightTphpLines } from './theme/utils/tphp-highlighter'

const configDir = path.dirname(fileURLToPath(import.meta.url))
const rawTphpGrammar = JSON.parse(
  fs.readFileSync(path.resolve(configDir, 'grammars/tphp.tmLanguage.json'), 'utf8')
)
const tphpLanguage = {
  ...rawTphpGrammar,
  name: 'tphp',
  aliases: ['typephp'],
  embeddedLangs: ['php', 'html', 'html-derivative'],
}

const SITE_URL = 'https://typephp.dev/'

const AUTHOR_ENTITY = {
  '@type': 'Person',
  '@id': `${SITE_URL}#author`,
  name: 'Reymart Calicdan',
  url: 'https://github.com/rcalicdan',
}

const DOC_SECTION_MAP: Record<string, { label: string; url: string }> = {
  'getting-started': {
    label: 'Getting Started',
    url: `${SITE_URL}docs/getting-started/installation`,
  },
  'core-concepts': {
    label: 'Enforcement Boundaries',
    url: `${SITE_URL}docs/core-concepts/function-contracts`,
  },
  'supported-types': {
    label: 'Type Reference & Algebra',
    url: `${SITE_URL}docs/supported-types/primitives-and-scalars`,
  },
  generics: {
    label: 'Runtime Generics',
    url: `${SITE_URL}docs/generics/class-generics-and-upper-bounds`,
  },
  testing: {
    label: 'Testing & Codebase Auditing',
    url: `${SITE_URL}docs/testing/pest-and-phpunit`,
  },
  advanced: {
    label: 'Architecture & Optimization',
    url: `${SITE_URL}docs/advanced/how-it-works`,
  },
  production: {
    label: 'Production & Performance',
    url: `${SITE_URL}docs/production/production-readiness`,
  },
}

function toIsoDate(value: unknown): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString()
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString()
    }
  }
  return undefined
}

export default withMermaid(
  defineConfig({
    title: 'TypePHP',
    description: 'Transparent Runtime Type Enforcement and Reified Generics for PHP.',
    base: '/',
    cleanUrls: true,

    rewrites: {
      'getting-started/:page*': 'docs/getting-started/:page*',
      'core-concepts/:page*': 'docs/core-concepts/:page*',
      'supported-types/:page*': 'docs/supported-types/:page*',
      'generics/:page*': 'docs/generics/:page*',
      'testing/:page*': 'docs/testing/:page*',
      'advanced/:page*': 'docs/advanced/:page*',
      'production/:page*': 'docs/production/:page*',
      'comparison.md': 'docs/comparison.md',
      'troubleshooting.md': 'docs/troubleshooting.md',
    },

    sitemap: {
      hostname: SITE_URL,
    },

    head: [
      ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
      ['link', { rel: 'alternate icon', href: '/favicon.ico' }],
      ['meta', { name: 'theme-color', content: '#0b0f19' }],
      ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
      ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
      [
        'link',
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
        },
      ],
      ['meta', { name: 'author', content: 'Reymart Calicdan' }],
      [
        'meta',
        {
          name: 'keywords',
          content:
            'TypePHP, PHP Generics, PHP Reified Generics, Runtime Type Safety, PHPDoc Runtime Validation, PHPStan, Psalm, Pest, Typestates, Typed Arrays',
        },
      ],
      [
        'link',
        {
          rel: 'prefetch',
          href: '/wasm/typephp-runtime.json.gz',
          as: 'fetch',
          crossorigin: 'anonymous',
        },
      ],
    ],

    transformPageData(pageData) {
      if (pageData.relativePath.startsWith('blog/page/') && pageData.params?.page) {
        const pageNum = pageData.params.page
        pageData.title = `TypePHP Engineering Blog (Page ${pageNum})`
        pageData.description = `Page ${pageNum} of the TypePHP engineering blog: deep dives, performance benchmarks, and release notes on pure-PHP runtime type checking and reified generics.`
      }
    },

    transformHead({ pageData }) {
      let routePath = pageData.relativePath
        .replace(/index\.md$/, '')
        .replace(/\.md$/, '')

      const docsFolders = [
        'getting-started',
        'core-concepts',
        'supported-types',
        'generics',
        'testing',
        'advanced',
        'production',
        'comparison',
        'troubleshooting',
      ]
      const firstSegment = routePath.split('/')[0]
      if (docsFolders.includes(firstSegment)) {
        routePath = `docs/${routePath}`
      }

      const canonicalUrl = `${SITE_URL}${routePath}`
      const rawTitle = pageData.title || 'TypePHP'
      const pageTitle = rawTitle.includes('TypePHP') ? rawTitle : `${rawTitle} | TypePHP`
      const pageDescription =
        pageData.description ||
        'Transparent runtime type enforcement for PHP. Eradicate DocBlock lies with reified generics, typed arrays, shapes, and 1-pass audit reporting in pure PHP.'

      const frontmatterImage = pageData.frontmatter.image
      const imageUrl = frontmatterImage
        ? frontmatterImage.startsWith('http')
          ? frontmatterImage
          : `${SITE_URL}${frontmatterImage.replace(/^\//, '')}`
        : `${SITE_URL}og-default.png`

      const isHome = routePath === ''
      const isPlayground = routePath === 'playground'
      const isBlogPage = routePath.startsWith('blog/page/')
      const isBlogIndex = routePath === 'blog/' || routePath === 'blog' || isBlogPage
      const isBlogArticle = routePath.startsWith('blog/') && !isBlogIndex
      const isDocPage = routePath.startsWith('docs/')
      const isLangHome = routePath === 'lang/' || routePath === 'lang'
      const isLangDoc = routePath.startsWith('lang/') && !isLangHome
      const isoDate = toIsoDate(pageData.frontmatter.date)

      const headTags: HeadConfig[] = [
        ['link', { rel: 'canonical', href: canonicalUrl }],
        ['meta', { property: 'og:site_name', content: 'TypePHP' }],
        ['meta', { property: 'og:type', content: isBlogArticle ? 'article' : 'website' }],
        ['meta', { property: 'og:title', content: pageTitle }],
        ['meta', { property: 'og:description', content: pageDescription }],
        ['meta', { property: 'og:url', content: canonicalUrl }],

        ['meta', { property: 'og:image', content: imageUrl }],
        ['meta', { property: 'og:image:width', content: '1200' }],
        ['meta', { property: 'og:image:height', content: '630' }],
        ['meta', { property: 'og:image:type', content: 'image/png' }],

        ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
        ['meta', { name: 'twitter:title', content: pageTitle }],
        ['meta', { name: 'twitter:description', content: pageDescription }],
        ['meta', { name: 'twitter:image', content: imageUrl }],
      ]

      if (isBlogArticle && isoDate) {
        headTags.push(['meta', { property: 'article:published_time', content: isoDate }])
        headTags.push([
          'meta',
          {
            property: 'article:author',
            content: String(pageData.frontmatter.author || 'Reymart Calicdan'),
          },
        ])
      }

      const jsonLdGraph: Record<string, unknown>[] = []

      if (isHome) {
        jsonLdGraph.push(
          {
            '@type': 'WebSite',
            '@id': `${SITE_URL}#website`,
            name: 'TypePHP',
            alternateName: ['typephp/typephp', 'TypePHP Runtime Type Checker'],
            url: SITE_URL,
            description: pageDescription,
            publisher: AUTHOR_ENTITY,
          },
          {
            '@type': 'SoftwareApplication',
            '@id': `${SITE_URL}#software`,
            name: 'TypePHP',
            alternateName: [
              'typephp/typephp',
              'TypePHP Runtime Type Checker',
              'Pure-PHP Reified Generics',
              'Reified Generics',
              'Typed Arrays',
            ],
            disambiguatingDescription:
              'Pure-PHP 8.1+ Composer runtime type checker and reified generics library (typephp/typephp), distinct from Swoole TypePHP (swoole/typephp), an AOT PHP-to-C++ compiler.',
            operatingSystem: 'Linux, macOS, Windows',
            applicationCategory: 'DeveloperApplication',
            softwareRequirements: 'PHP 8.1+',
            description:
              'Pure-PHP 8.1+ runtime type checker that eradicates DocBlock lies by enforcing PHPDoc contracts, reified generics, typed arrays, array shapes, and in-place typestates with zero C-extensions.',
            url: SITE_URL,
            downloadUrl: 'https://packagist.org/packages/typephp/typephp',
            installUrl: 'https://packagist.org/packages/typephp/typephp',
            image: `${SITE_URL}og-default.png`,
            license: 'https://opensource.org/licenses/MIT',
            isAccessibleForFree: true,
            sameAs: [
              'https://github.com/typephp-php/typephp',
              'https://github.com/typephp-php',
              'https://packagist.org/packages/typephp/typephp',
            ],
            author: AUTHOR_ENTITY,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
            },
          },
          {
            '@type': 'SoftwareSourceCode',
            '@id': `${SITE_URL}#source`,
            name: 'typephp/typephp',
            codeRepository: 'https://github.com/typephp-php/typephp',
            programmingLanguage: 'PHP',
            runtimePlatform: 'PHP 8.1+',
            license: 'https://opensource.org/licenses/MIT',
            targetProduct: { '@id': `${SITE_URL}#software` },
            author: AUTHOR_ENTITY,
          }
        )
      } else if (isLangHome) {
        jsonLdGraph.push(
          {
            '@type': 'SoftwareApplication',
            '@id': `${SITE_URL}lang/#software`,
            name: 'TypePHP Lang (.tphp)',
            alternateName: ['typephp/lang', 'tphp'],
            operatingSystem: 'Linux, macOS, Windows',
            applicationCategory: 'DeveloperApplication',
            softwareRequirements: 'PHP 8.3+, typephp/typephp',
            description:
              'Structural .tphp to PHP 8.3+ transpiler, Composer autoloader, incremental AOT builder, static analysis bridge (tphp check), PSR-12 formatter, and stdio LSP proxy powered by typephp/typephp.',
            url: canonicalUrl,
            downloadUrl: 'https://packagist.org/packages/typephp/lang',
            installUrl: 'https://packagist.org/packages/typephp/lang',
            image: `${SITE_URL}og-default.png`,
            license: 'https://opensource.org/licenses/MIT',
            isAccessibleForFree: true,
            isPartOf: { '@id': `${SITE_URL}#website` },
            author: AUTHOR_ENTITY,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
            },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'TypePHP Lang (.tphp)', item: canonicalUrl },
            ],
          }
        )
      } else if (isLangDoc) {
        jsonLdGraph.push(
          {
            '@type': 'TechArticle',
            headline: rawTitle,
            description: pageDescription,
            url: canonicalUrl,
            mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
            author: AUTHOR_ENTITY,
            about: { '@id': `${SITE_URL}lang/#software` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'TypePHP Lang', item: `${SITE_URL}lang/` },
              { '@type': 'ListItem', position: 3, name: rawTitle, item: canonicalUrl },
            ],
          }
        )
        if (routePath === 'lang/docs/faq') {
          jsonLdGraph.push({
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: 'Why is declare(strict_types=0); forbidden in .tphp? Can it break existing PHP code?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Every .tphp file enforces declare(strict_types=1); automatically via StrictTypesEnforcer and rejects strict_types=0 with a TranspileError. Renaming legacy .php code that relies on type juggling (like passing \'42\' to int or 123 to strlen()) to .tphp will throw a TypeError; keep weak-typing-dependent files as .php or cast explicitly.',
                },
              },
              {
                '@type': 'Question',
                name: 'Can I install typephp/lang as a require-dev dependency like TypeScript?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Yes. Put typephp/lang in require-dev and run vendor/bin/tphp build --force --strict before uninstalling it (composer install --no-dev). Optionally also require typephp/typephp directly to keep Phase 2 runtime enforcement in production.',
                },
              },
              {
                '@type': 'Question',
                name: 'How do I run PHPStan on .tphp files with tphp check, including erased generics?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Run vendor/bin/tphp check: it mirrors your project into an isolated shadow workspace with expanded multi-line PHPDocs, rewrites .tphp paths in phpstan-baseline.neon on shadow copies only, and remaps diagnostics to clickable file.tphp:line locations. With enabled set to false in typephp.php you get erased static-only generics at zero runtime cost; hybrid and full runtime modes keep live typephp/typephp enforcement in dev or production.',
                },
              },
              {
                '@type': 'Question',
                name: 'Should I set out_dir to dist or null?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'dist (the default) writes an isolated AOT build tree and emits dist/autoload.php, while null compiles side-by-side .php files next to each .tphp file, ideal for Packagist libraries. Run tphp clean --side-by-side before resuming JIT edits locally.',
                },
              },
            ],
          })
        }
      } else if (isPlayground) {
        jsonLdGraph.push(
          {
            '@type': 'WebApplication',
            name: 'TypePHP Interactive PHP 8.5 WebAssembly Playground',
            url: canonicalUrl,
            description: pageDescription,
            applicationCategory: 'DeveloperApplication',
            operatingSystem: 'All',
            browserRequirements: 'Requires WebAssembly and Web Workers',
            isAccessibleForFree: true,
            author: AUTHOR_ENTITY,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
            },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'Playground', item: canonicalUrl },
            ],
          }
        )
      } else if (isBlogIndex) {
        const pageNum = pageData.params?.page
        jsonLdGraph.push(
          {
            '@type': 'Blog',
            name: pageNum
              ? `TypePHP Engineering Blog (Page ${pageNum})`
              : 'TypePHP Engineering Blog',
            url: canonicalUrl,
            description: pageDescription,
            publisher: AUTHOR_ENTITY,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: pageNum
              ? [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
                { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}blog/` },
                { '@type': 'ListItem', position: 3, name: `Page ${pageNum}`, item: canonicalUrl },
              ]
              : [
                { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
                { '@type': 'ListItem', position: 2, name: 'Blog', item: canonicalUrl },
              ],
          }
        )
      } else if (isBlogArticle) {
        const authorName = String(pageData.frontmatter.author || 'Reymart Calicdan')
        jsonLdGraph.push(
          {
            '@type': 'BlogPosting',
            headline: rawTitle,
            description: pageDescription,
            url: canonicalUrl,
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': canonicalUrl,
            },
            image: imageUrl,
            ...(isoDate ? { datePublished: isoDate, dateModified: isoDate } : {}),
            author: {
              '@type': 'Person',
              name: authorName,
              url: 'https://github.com/rcalicdan',
            },
            publisher: AUTHOR_ENTITY,
            about: { '@id': `${SITE_URL}#software` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
              { '@type': 'ListItem', position: 2, name: 'Blog', item: `${SITE_URL}blog/` },
              { '@type': 'ListItem', position: 3, name: rawTitle, item: canonicalUrl },
            ],
          }
        )
      } else if (isDocPage) {
        const segments = routePath.split('/').filter(Boolean)
        const sectionSlug = segments.length >= 3 ? segments[1] : undefined
        const sectionInfo = sectionSlug ? DOC_SECTION_MAP[sectionSlug] : undefined

        const breadcrumbItems: Record<string, unknown>[] = [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        ]
        if (sectionInfo) {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: 2,
            name: sectionInfo.label,
            item: sectionInfo.url,
          })
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: 3,
            name: rawTitle,
            item: canonicalUrl,
          })
        } else {
          breadcrumbItems.push({
            '@type': 'ListItem',
            position: 2,
            name: rawTitle,
            item: canonicalUrl,
          })
        }

        jsonLdGraph.push(
          {
            '@type': 'TechArticle',
            headline: rawTitle,
            description: pageDescription,
            url: canonicalUrl,
            mainEntityOfPage: {
              '@type': 'WebPage',
              '@id': canonicalUrl,
            },
            author: AUTHOR_ENTITY,
            about: { '@id': `${SITE_URL}#software` },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: breadcrumbItems,
          }
        )

        if (routePath === 'docs/troubleshooting') {
          jsonLdGraph.push({
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: 'What is the difference between TypePHP (typephp/typephp) and Swoole TypePHP?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'TypePHP (typephp/typephp on Packagist, typephp.dev) is a 100% pure-PHP 8.1+ Composer library that enforces PHPDoc contracts, reified generics, array shapes, and typestates at runtime on standard PHP and frameworks like Laravel, Symfony, and Shopware. Swoole TypePHP is a separate Ahead-of-Time compiler that translates a PHP subset into C++ native binaries.',
                },
              },
              {
                '@type': 'Question',
                name: 'Does TypePHP work with Laravel, Symfony, Pest, and PHPUnit?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Yes. TypePHP hooks into Composer autoloading automatically and works as a drop-in across Laravel, Symfony, Shopware, WordPress, Pest, and PHPUnit with zero C-extensions or build steps.',
                },
              },
              {
                '@type': 'Question',
                name: 'Can I run TypePHP alongside PHPStan or Psalm?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'Yes. PHPStan and Psalm verify static code structure at compile time, while TypePHP enforces those same PHPDoc contracts at runtime against live dynamic data, database rows, API payloads, and generic containers.',
                },
              },
            ],
          })
        }
      }

      if (jsonLdGraph.length > 0) {
        headTags.push([
          'script',
          { type: 'application/ld+json' },
          JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': jsonLdGraph,
          }),
        ])
      }

      return headTags
    },

    markdown: {
      math: true,
      languageAlias: {
        neon: 'yaml',
      },
      config(md) {
        const defaultHighlight = md.options.highlight
        md.options.highlight = (str, lang, attrs) => {
          const baseLang = lang.split(':')[0].trim().toLowerCase()
          if (baseLang === 'tphp' || baseLang === 'typephp') {
            return `<pre class="shiki tphp-shiki" tabindex="0"><code>${highlightTphpLines(str)}</code></pre>`
          }
          return defaultHighlight ? defaultHighlight(str, lang, attrs) : ''
        }
      },
      async shikiSetup(shiki) {
        await shiki.loadLanguage('html')
        await shiki.loadLanguage('html-derivative')
        await shiki.loadLanguage('php')
        await shiki.loadLanguage(tphpLanguage)
      },
    },

    vite: {
      resolve: {
        alias: [
          {
            find: /^.*[\\/]VPNavBarMenu\.vue$/,
            replacement: path.resolve(configDir, 'theme/components/DynamicNavBarMenu.vue'),
          },
          {
            find: /^.*[\\/]VPNavScreenMenu\.vue$/,
            replacement: path.resolve(configDir, 'theme/components/DynamicNavScreenMenu.vue'),
          },
        ],
      },
      assetsInclude: [/\.dat$/, /\.wasm$/, /\.so$/],
      worker: {
        format: 'es',
      },
      optimizeDeps: {
        include: [
          'fastdom',
          'fastdom/extensions/fastdom-promised.js',
          'dayjs',
          'dayjs/plugin/customParseFormat.js',
          'dayjs/plugin/advancedFormat.js',
          'dayjs/plugin/isoWeek.js',
        ],
        esbuildOptions: {
          loader: {
            '.dat': 'file',
            '.so': 'file',
            '.wasm': 'file',
          },
        },
        exclude: [
          '@php-wasm/web-7-4',
          '@php-wasm/web-8-0',
          '@php-wasm/web-8-1',
          '@php-wasm/web-8-2',
          '@php-wasm/web-8-3',
          '@php-wasm/web-8-4',
        ],
      },
      build: {
        target: 'esnext',
      },
    },

    themeConfig: {
      siteTitle: 'TypePHP',
      logo: '/favicon.svg',
      nav: [
        { text: 'Home', link: '/' },
        { text: 'Documentation', link: '/docs/getting-started/installation' },
        { text: 'Lang (.tphp)', link: '/lang/' },
        { text: 'Playground', link: '/playground' },
        { text: 'Generics', link: '/docs/generics/class-generics-and-upper-bounds' },
        { text: 'Blog', link: '/blog/' },
      ],
      sidebar: {
        '/docs/': [
          {
            text: 'Getting Started',
            items: [
              { text: 'Installation', link: '/docs/getting-started/installation' },
              { text: 'Quick Start', link: '/docs/getting-started/quick-start' },
              { text: 'Comparison with Other Tools', link: '/docs/comparison' },
              { text: 'Configuration', link: '/docs/getting-started/configuration' },
              { text: 'CLI Commands Reference', link: '/docs/getting-started/cli-commands' },
              { text: 'Playground Guide', link: '/docs/getting-started/playground' },
            ],
          },
          {
            text: 'Enforcement Boundaries',
            items: [
              { text: 'Function & Method Contracts', link: '/docs/core-concepts/function-contracts' },
              { text: 'Liskov & DocBlock Inheritance', link: '/docs/core-concepts/liskov-and-inheritance' },
              { text: 'Inline Variables & Destructuring', link: '/docs/core-concepts/inline-variables' },
              { text: 'Class Property Validation & Hooks', link: '/docs/core-concepts/property-validation' },
              { text: 'Constant Contracts', link: '/docs/core-concepts/constant-contracts' },
              { text: 'By-Reference Contracts & Mutations', link: '/docs/core-concepts/by-reference-contracts' },
              { text: 'Magic Annotations (@property & @method)', link: '/docs/core-concepts/magic-annotations' },
            ],
          },
          {
            text: 'Type Reference & Algebra',
            items: [
              { text: 'Primitives, Ranges & Refinements', link: '/docs/supported-types/primitives-and-scalars' },
              { text: 'Arrays, Lists & Shape Composition', link: '/docs/supported-types/arrays-and-shapes' },
              { text: 'Callables & Closures', link: '/docs/supported-types/callables-and-closures' },
              { text: 'Iterators & Generators', link: '/docs/supported-types/iterators-and-generators' },
              { text: 'Unions, Intersections & Conditionals', link: '/docs/supported-types/unions-intersections-and-conditionals' },
              { text: 'Type Aliases (@phpstan-type)', link: '/docs/supported-types/type-aliases' },
            ],
          },
          {
            text: 'Runtime Generics (Flagship)',
            items: [
              { text: 'Class Generics & Upper Bounds', link: '/docs/generics/class-generics-and-upper-bounds' },
              { text: 'Function & Static Method Generics', link: '/docs/generics/function-and-static-method-generics' },
              { text: 'Explicit Template Binding (@template-bind)', link: '/docs/generics/explicit-template-binding' },
              { text: 'Native PHP Reification (Stubs)', link: '/docs/generics/native-php-reification' },
              { text: 'Generic Variance', link: '/docs/generics/generic-variance' },
              { text: 'Mutable Generics & Typestates (@self-out)', link: '/docs/generics/mutable-generics-and-typestates' },
              { text: 'Inheritance, Interfaces & Traits', link: '/docs/generics/inheritance-interfaces-and-traits' },
              { text: 'Advanced Generic Patterns', link: '/docs/generics/advanced-generic-patterns' },
              { text: 'Cloning Generic Objects', link: '/docs/generics/cloning-generic-objects' },
            ],
          },
          {
            text: 'Testing & Codebase Auditing',
            items: [
              { text: 'Pest & PHPUnit Integration', link: '/docs/testing/pest-and-phpunit' },
              { text: 'Violation Reporting & Auditing', link: '/docs/testing/violation-reporting' },
            ],
          },
          {
            text: 'Architecture & Optimization',
            items: [
              { text: 'How It Works (StreamWrapper & LTW)', link: '/docs/advanced/how-it-works' },
              { text: 'Compile-Time Check Elimination', link: '/docs/advanced/compile-time-elimination' },
              { text: 'Stub Files (Third-Party Overrides)', link: '/docs/advanced/stubs' },
              { text: 'Vendor Isolation & Path Filtering', link: '/docs/advanced/vendor-and-path-filtering' },
              { text: 'Ignore Annotations (@typephp-ignore)', link: '/docs/advanced/ignore-annotations' },
              { text: 'Building Extensions', link: '/docs/advanced/extensions' },
              { text: 'Exception Handling', link: '/docs/advanced/exception-handling' },
            ],
          },
          {
            text: 'Production & Performance',
            items: [
              { text: 'Production Readiness & Strategy', link: '/docs/production/production-readiness' },
              { text: 'Performance & JIT Benchmarks', link: '/docs/production/performance-considerations' },
            ],
          },
          {
            text: 'Community & Support',
            items: [
              { text: 'Troubleshooting & FAQ', link: '/docs/troubleshooting' },
              { text: 'Blog & Announcements', link: '/blog/' },
            ],
          },
        ],

        '/lang/docs/': [
          {
            text: 'Getting Started',
            items: [
              { text: 'Overview', link: '/lang/' },
              { text: 'Installation & Requirements', link: '/lang/docs/getting-started/installation' },
              { text: 'Quick Start', link: '/lang/docs/getting-started/quick-start' },
              { text: 'Configuration (typephp.php)', link: '/lang/docs/getting-started/configuration' },
              { text: 'Editor Plugins & LSP', link: '/lang/docs/ide/lsp-and-editors' },
            ],
          },
          {
            text: 'Types & Declarations',
            items: [
              { text: 'Generics, Bounds & Variance', link: '/lang/docs/syntax/generics-and-variance' },
              { text: 'Primary Constructors', link: '/lang/docs/syntax/primary-constructors' },
              { text: 'Runtime Inference & Clone Widening', link: '/lang/docs/syntax/runtime-inference-and-cloning' },
              { text: 'Inheritance, Interfaces & Traits', link: '/lang/docs/syntax/inheritance-interfaces-and-traits' },
              { text: 'Properties, Hooks & Constants', link: '/lang/docs/syntax/properties-hooks-and-constants' },
              { text: 'Type Aliases & Imports', link: '/lang/docs/syntax/type-aliases-and-imports' },
              { text: 'Typestates & Out Parameters', link: '/lang/docs/syntax/typestates-and-out-params' },
            ],
          },
          {
            text: 'Callables & Expressions',
            items: [
              { text: 'Functions & Arrow Callables', link: '/lang/docs/syntax/functions-and-callables' },
              { text: 'Short Functions', link: '/lang/docs/syntax/short-functions' },
              { text: 'Multi-Line Short Closures', link: '/lang/docs/syntax/multi-line-short-closures' },
              { text: 'Typed Local Variables', link: '/lang/docs/syntax/typed-local-variables' },
              { text: 'Call-Site Generics, FCCs & Pipes', link: '/lang/docs/syntax/expressions-locals-and-pipes' },
            ],
          },
          {
            text: 'Interop & Toolchain',
            items: [
              { text: 'PHP & PHPDoc Interop', link: '/lang/docs/toolchain/php-interop' },
              { text: 'Using TypePHP with Symfony', link: '/lang/docs/toolchain/symfony' },
              { text: 'Built-In PHP, C Extensions & Stubs', link: '/lang/docs/toolchain/native-php-and-stubs' },
              { text: 'Composer Autoloading & Testing', link: '/lang/docs/toolchain/autoloading-and-testing' },
              { text: 'CLI, AOT Builds & Deployments', link: '/lang/docs/toolchain/cli-and-builds' },
              { text: 'Static Analysis (tphp check)', link: '/lang/docs/toolchain/static-analysis' },
              { text: 'Formatter (tphp fmt)', link: '/lang/docs/toolchain/formatter' },
              { text: 'Extensions (lang.paths)', link: '/lang/docs/toolchain/extensions' },
            ],
          },
          {
            text: 'Reference',
            items: [
              { text: 'Type Lowering & Forbidden Rules', link: '/lang/docs/syntax/type-lowering-and-rules' },
              { text: 'Architecture, Source Maps & Roadmap', link: '/lang/docs/reference/architecture-and-sourcemaps' },
              { text: 'Comparison with Alternatives', link: '/lang/docs/getting-started/comparison' },
              { text: 'FAQ', link: '/lang/docs/faq' },
            ],
          },
        ],
      },
      socialLinks: [],
      search: {
        provider: 'local',
      },
    },
  })
)
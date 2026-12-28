// https://nuxt.com/docs/api/configuration/nuxt-config
import tailwindcss from '@tailwindcss/vite';

/**
 * Set on Vercel only, which serves the pages: the server that answers /api and
 * hosts the lives (deploy/README.md). Empty, this site does everything itself.
 */
const API_ORIGIN = (process.env.ROOM_API_ORIGIN || '').replace(/\/+$/, '');

/**
 * What a page may load. The scripts written in the pages themselves (Nuxt, the colour
 * mode) need 'unsafe-inline'; jsdelivr serves the Monaco editor.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob:",
  "worker-src 'self' blob: data:",
  `connect-src 'self' data: blob: https://api.iconify.design https://cdn.jsdelivr.net ${API_ORIGIN && `${API_ORIGIN} ${API_ORIGIN.replace(/^http/, 'ws')}`}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  routeRules: {
    '/': { ssr: true },
    '/about': { ssr: true },
    '/contact': { ssr: true },
    '/terms': { ssr: true },
    '/privacy': { ssr: true },
    '/fr/': { ssr: true },
    '/fr/about': { ssr: true },
    '/fr/contact': { ssr: true },
    '/fr/terms': { ssr: true },
    '/fr/privacy': { ssr: true },
    // For the pages rendered on Vercel; the browsers' requests take the route below.
    ...(API_ORIGIN ? { '/api/**': { proxy: `${API_ORIGIN}/api/**` } } : {}),
  },
  // The development server needs more than these allow.
  $production: { routeRules: { '/**': { headers: SECURITY_HEADERS } } },
  // Not used, and some versions let any page open in the browser send them commands.
  devtools: { enabled: false },

  app: {
    head: {
      link: [
        // The tab follows the theme of the browser, not the one chosen on the site.
        { rel: 'icon', href: '/favicon.ico', sizes: '32x32' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon-light.svg', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon-dark.svg', media: '(prefers-color-scheme: dark)' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap',
        },
      ],
    },
  },

  modules: [
    '@nuxt/icon',
    '@nuxt/content',
    '@nuxtjs/color-mode',
    '@nuxtjs/i18n',
    '@nuxt/eslint',
    '@pinia/nuxt',
    '@vueuse/nuxt'
  ],

  i18n: {
    locales: [{
      code: 'en',
      iso: 'en-US',
      name: 'English(US)',
      // One file per area of the school, merged at load time.
      files: ['en.json', 'en/account.json', 'en/catalog.json', 'en/community.json', 'en/shop.json', 'en/slides.json', 'en/tutor.json', 'en/workshop.json']
    },
    {
      code: 'fr',
      iso: 'fr-FR',
      name: 'Français',
      files: ['fr.json', 'fr/account.json', 'fr/catalog.json', 'fr/community.json', 'fr/shop.json', 'fr/slides.json', 'fr/tutor.json', 'fr/workshop.json']
    }],
    strategy: 'prefix_except_default',
    defaultLocale: 'en',
    langDir: './',
    vueI18n: './i18n.options.ts',
  },

  colorMode: {
    classSuffix: '',
  },

  css: ['~/assets/css/main.css'],

  // The styles of the icons stay under the utilities, so that `size-5` applies.
  icon: { cssLayer: 'components' },

  vite: { plugins: [tailwindcss()] },

  content: {
    build: {
      markdown: {
        highlight: {
          theme: {
            default: 'vitesse-light',
            dark: 'vitesse-dark',
          },
        },
        remarkPlugins: {
          'rehype-external-links': {}
        }
      },
    }
  },
  // The WebSocket of the lives (server/api/live/[id]/socket.ts).
  nitro: {
    experimental: { websocket: true },
    ...(API_ORIGIN ? {
      vercel: {
        config: {
          version: 3,
          routes: [{
            src: '^/api/(.*)$',
            dest: `${API_ORIGIN}/api/$1`,
            // @ts-expect-error `transforms` is read by Vercel, and missing from the types of Nitro.
            // Proves to the server that the visitor's address was given by Vercel.
            transforms: [{ type: 'request.headers', op: 'set', target: { key: 'x-room-proxy' }, args: '$ROOM_PROXY_SECRET', env: ['ROOM_PROXY_SECRET'] }],
          }],
        },
      },
    } : {}),
  },
  devServer: {
    // This computer only: the development server gives access to the files of the project.
    host: '127.0.0.1',
    port: Number(process.env.NUXT_PORT) || 5555,
  },
  runtimeConfig: {
    API_BASE_URL: process.env.NUXT_PUBLIC_API_BASE || "http://127.0.0.1:5555/",

    POCKETBASE_URL: process.env.POCKETBASE_URL,
    POCKETBASE_ADMIN_EMAIL: process.env.POCKETBASE_ADMIN_EMAIL,
    POCKETBASE_ADMIN_PASSWORD: process.env.POCKETBASE_ADMIN_PASSWORD,

    // Compilation service of the Arduino workshop (docker/arduino-compiler,
    // started locally with `make dev-compiler`). Only this server calls it.
    ARDUINO_COMPILER_URL: process.env.ARDUINO_COMPILER_URL || 'http://127.0.0.1:8200',

    // The tutor (server/utils/tutor.ts). `TUTOR_DEMO=1`: answers written in advance, for
    // demonstrations. Otherwise the key of Grok is needed: without it there is no tutor.
    TUTOR_DEMO: process.env.TUTOR_DEMO || '',
    XAI_API_KEY: process.env.XAI_API_KEY || '',
    TUTOR_API_URL: process.env.TUTOR_API_URL || 'https://api.grok.com/v1',
    TUTOR_MODEL: process.env.TUTOR_MODEL || 'grok-4.3',

    NODE_ENV: process.env.NODE_ENV || 'DEV',
    COOKIE_NAME: process.env.COOKIE_NAME || "__room_session",
    COOKIE_SECRET: process.env.COOKIE_SECRET || "secret",
    // Public address of the app: the OAuth providers send the browser back to it.
    // Empty means "the address of the request".
    APP_URL: process.env.APP_URL || process.env.ROOM_APP_URL || '',
    public: {
      APP_NAME: process.env.APP_NAME || "room",
      ENV: process.env.ENV || 'DEV',
      LIVE_ORIGIN: API_ORIGIN,
    },
  }
})
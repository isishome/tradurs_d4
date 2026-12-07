/* eslint-env node */

/*
 * This file runs in a Node context (it's NOT transpiled by Babel), so use only
 * the ES6 features that are supported by your Node version. https://node.green/
 */

// Configuration for your app
// https://v2.quasar.dev/quasar-cli-vite/quasar-config-js

import { defineConfig as configure } from '#q-app'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import htmlPatches from './scripts/quasar-html.cjs'
import { readFileSync } from 'node:fs'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const { quasarHtml } = htmlPatches
const rootPackage = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
//const { mergeConfig } = require('vite')

export default configure(function (ctx = {}) {
  return {
    // https://v2.quasar.dev/quasar-cli-vite/prefetch-feature
    preFetch: true,

    // app boot file (/src/boot)
    // --> boot files are part of "main.js"
    // https://v2.quasar.dev/quasar-cli-vite/boot-files
    boot: ['i18n', 'axios', 'register', 'image-fallback', 'page-restore'],

    // https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#css
    css: ['app.css', 'common.css'],

    // https://github.com/quasarframework/quasar/tree/dev/extras
    extras: [
      // 'ionicons-v4',
      // 'mdi-v5',
      // 'fontawesome-v6',
      // 'eva-icons',
      // 'themify',
      // 'line-awesome',
      // 'roboto-font-latin-ext', // this or either 'roboto-font', NEVER both!
      //'roboto-font', // optional, you are not bound to it
      //'material-icons', // optional, you are not bound to it
    ],

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#build
    build: {
      env: {
        clientPrefix: ['VITE_'],
        file: [ctx.dev ? '.env.development' : '.env.production', ctx.dev ? '.env.development.local' : '.env.production.local']
      },
      vueOptionsAPI: true,
      alias: Object.fromEntries(['src', 'boot', 'stores', 'components', 'layouts', 'pages', 'assets'].map(name => [name, path.resolve(__dirname, name === 'src' ? 'src' : `src/${name}`)])),
      target: {
        browser: ['es2019', 'edge88', 'firefox78', 'chrome87', 'safari13.1'],
        node: 'node22'
      },

      vueRouterMode: 'history', // available values: 'hash', 'history'
      // vueRouterBase,
      // vueDevtools,
      // vueOptionsAPI: false,

      // rebuildCache: true, // rebuilds Vite/linter/etc cache on startup

      // publicPath: '/',
      // analyze: true,
      // env: {},
      // rawDefine: {}
      // ignorePublicFolder: true,
      // minify: false,
      // polyfillModulePreload: true,
      // distDir

      extendViteConf(viteConf, { isServer = false } = {}) {
        viteConf.plugins = [...(viteConf.plugins || []), quasarHtml()]
        // The HTML patches must also transform Quasar's source in SSR.
        viteConf.ssr = { ...viteConf.ssr, noExternal: [...(viteConf.ssr?.noExternal || []), 'quasar'] }
        if (!isServer) {
          viteConf.build = {
            ...viteConf.build,
            rolldownOptions: {
              ...viteConf.build?.rolldownOptions,
              // Preserve the immutable filenames used by critical CSS selection.
              output: {
                entryFileNames: 'assets/[name].[hash].js',
                chunkFileNames: 'assets/[name].[hash].js',
                assetFileNames: 'assets/[name].[hash][extname]',
                hashCharacters: 'hex'
              }
            }
          }
        }
        viteConf.define.__VUE_PROD_HYDRATION_MISMATCH_DETAILS__ = false
        {
          // Keep ONNX's variable WASM import out of Vite import analysis:
          // it injects /@vite/client (DOM-only) into the worker dependency.
          // Use the identical pinned ESM runtime as the production worker.
          viteConf.resolve = {
            ...viteConf.resolve,
            alias: [
              { find: /^onnxruntime-web$/, replacement: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs' },
              ...(Array.isArray(viteConf.resolve?.alias)
                ? viteConf.resolve.alias
                : Object.entries(viteConf.resolve?.alias || {}).map(([find, replacement]) => ({ find, replacement })))
            ]
          }
        }
        // The initial dependency scan does not traverse the lazy OCR worker.
        // Discovering these on the first scan triggers Vite's full-page reload.
        viteConf.optimizeDeps = {
          ...viteConf.optimizeDeps,
          exclude: [...new Set([...(viteConf.optimizeDeps?.exclude || []), 'quasar'])],
          include: [...new Set([
            ...(viteConf.optimizeDeps?.include || []),
            'ppu-paddle-ocr/web'
          ])],
          // ONNX uses native BigInt. This affects development prebundling only;
          // keep the existing production browser target unchanged.
          rolldownOptions: {
            ...viteConf.optimizeDeps?.rolldownOptions,
            transform: { target: 'es2020' }
          }
        }
        // ONNX's WASM-only ESM runtime requires modern syntax. Load its pinned
        // distribution in the OCR worker without changing the site's target.
        viteConf.worker = {
          ...viteConf.worker,
          format: 'es',
          plugins: () => [{
            name: 'ocr-onnx-wasm-runtime',
            enforce: 'pre',
            resolveId(id) {
              if (id === 'onnxruntime-web') return {
                id: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs',
                external: true
              }
            }
          }]
        }
        // viteConf.build = mergeConfig(viteConf.build, {
        //   rollupOptions: {
        //     output: {
        //       inlineDynamicImports: false,
        //       manualChunks: (id) => {
        //         if (id.includes('d4/src/components')) return 'd4_component'
        //         if (id.includes('d4/src/pages')) return 'd4_pages'
        //         if (
        //           id.includes('node_modules/@quasar') ||
        //           id.includes('node_modules/quasar')
        //         )
        //           return 'quasar'
        //         if (id.includes('node_modules')) return 'vendor'
        //       }
        //     }
        //   }
        // })

        if (!isServer) viteConf.server = {
          ...(viteConf.server || {}),
          hmr: {
            protocol: 'ws',
            host: 'localhost',
            port: 24690,
            clientPort: 24690
          }
        }
      },
      // viteVuePluginOptions: {},

      vitePlugins: [
        [
          '@intlify/unplugin-vue-i18n/vite',
          {
            // if you want to use Vue I18n Legacy API, you need to set `compositionOnly: false`
            // compositionOnly: false,

            runtimeOnly: false,
            ssr: true,

            // you need to set i18n resource including paths !
            include: [path.resolve(__dirname, './src/i18n/ko/index.ts'), path.resolve(__dirname, './src/i18n/en/index.ts')]
          }
        ]
      ]
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#devServer
    devServer: {
      // https: true
      host: 'localhost', // bind dev server to loopback only (not exposed on the network)
      open: false // opens browser window automatically
    },

    // https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#framework
    framework: {
      config: {
        dark: true,
        notify: {
          position: 'top',
          classes: 'notify'
        }
      },

      // iconSet: 'material-icons', // Quasar icon set
      // lang: 'en-US', // Quasar language pack

      // For special cases outside of where the auto-import strategy can have an impact
      // (like functional components as one of the examples),
      // you can manually specify Quasar components/directives to be available everywhere:
      //
      // components: [],
      // directives: [],

      // Quasar plugins
      plugins: ['Cookies', 'Dialog', 'Notify', 'Meta', 'LocalStorage']
    },

    // animations: 'all', // --- includes all animations
    // https://v2.quasar.dev/options/animations
    animations: [],

    // https://v2.quasar.dev/quasar-cli-vite/quasar-config-js#sourcefiles
    // sourceFiles: {
    //   rootComponent: 'src/App.vue',
    //   router: 'src/router/index',
    //   store: 'src/store/index',
    //   registerServiceWorker: 'src-pwa/register-service-worker',
    //   serviceWorker: 'src-pwa/custom-service-worker',
    //   pwaManifestFile: 'src-pwa/manifest.json',
    //   electronMain: 'src-electron/electron-main',
    //   electronPreload: 'src-electron/electron-preload'
    // },

    // https://v2.quasar.dev/quasar-cli-vite/developing-ssr/configuring-ssr
    ssr: {
      // ssrPwaHtmlFilename: 'offline.html', // do NOT use index.html as name!
      // will mess up SSR

      // extendSSRWebserverConf (esbuildConf) {},
      // Production installs dist/ssr/package.json, which does not inherit the
      // root overrides. Carry only the security pin the SSR install needs;
      // copying the qs pin would downgrade the version src-ssr resolves.
      extendSSRPackageJson (json) {
        json.overrides = { 'engine.io-client': rootPackage.overrides['engine.io-client'] }
      },

      pwa: false,

      // manualStoreHydration: true,
      // manualPostHydrationTrigger: true,

      prodPort: 6090, // The default port that the production server should use
      // (gets superseded if process.env.PORT is specified at runtime)

      middlewares: [
        'resource-status',
        'render' // keep this as last one
      ]
    },

    // https://v2.quasar.dev/quasar-cli-vite/developing-pwa/configuring-pwa
    pwa: {
      workboxMode: 'generateSW', // or 'injectManifest'
      injectPwaMetaTags: true,
      swFilename: 'sw.js',
      manifestFilename: 'manifest.json',
      useCredentialsForManifestTag: false
      // useFilenameHashes: true,
      // extendGenerateSWOptions (cfg) {}
      // extendInjectManifestOptions (cfg) {},
      // extendManifestJson (json) {}
      // extendPWACustomSWConf (esbuildConf) {}
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-cordova-apps/configuring-cordova
    cordova: {
      // noIosLegacyBuildFlag: true, // uncomment only if you know what you are doing
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-capacitor-apps/configuring-capacitor
    capacitor: {
      hideSplashscreen: true
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-electron-apps/configuring-electron
    electron: {
      // extendElectronMainConf (esbuildConf)
      // extendElectronPreloadConf (esbuildConf)

      inspectPort: 5858,

      bundler: 'packager', // 'packager' or 'builder'

      packager: {
        // https://github.com/electron-userland/electron-packager/blob/master/docs/api.md#options
        // OS X / Mac App Store
        // appBundleId: '',
        // appCategoryType: '',
        // osxSign: '',
        // protocol: 'myapp://path',
        // Windows only
        // win32metadata: { ... }
      },

      builder: {
        // https://www.electron.build/configuration/configuration

        appId: 'd4-ssr'
      }
    },

    // Full list of options: https://v2.quasar.dev/quasar-cli-vite/developing-browser-extensions/configuring-bex
    bex: {
      contentScripts: ['my-content-script']

      // extendBexScriptsConf (esbuildConf) {}
      // extendBexManifestJson (json) {}
    }
  }
})

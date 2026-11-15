// @ts-check
import { defineConfig } from 'astro/config';
import { readFile } from 'node:fs/promises';
import sitemap from '@astrojs/sitemap';
import { SITE_URL } from './src/site.js';
import { siteOrigin, includeInSitemap } from './src/scripts/seo.js';

const origin = siteOrigin(process.env.ASTRO_SITE || SITE_URL);
const base = process.env.ASTRO_BASE || '/';

// Dev server only. DuckDB's published scripts link to source maps whose
// original files are not in the npm package, so Vite prints one warning per
// missing file. Serve those scripts without the source-map link instead.
/** @returns {import('vite').Plugin} */
function skipDuckdbSourceMaps() {
  const duckdbScript = /[\\/]@duckdb[\\/]duckdb-wasm[\\/]dist[\\/][^\\/]+\.m?js$/;
  return {
    name: 'skip-duckdb-source-maps',
    apply: 'serve',
    enforce: 'pre',
    async load(id) {
      // Only requests for the script itself (Vite may add a `?v=` cache key).
      // Leave other imports, such as `?url`, to Vite.
      const [file, query = ''] = id.split('?');
      if (!duckdbScript.test(file) || [...new URLSearchParams(query).keys()].some((key) => key !== 'v')) return null;
      const code = await readFile(file, 'utf8');
      // An empty map tells Vite there is deliberately no source map to build.
      return { code: code.replace(/\/\/# sourceMappingURL=\S+\s*$/, ''), map: { mappings: '' } };
    },
  };
}

// https://astro.build/config
export default defineConfig({
  // Pages supplies its configured domain; the public HTTPS domain is the default.
  site: origin,
  base,
  integrations: [sitemap({ filter: (page) => includeInSitemap(page, origin, base) })],
  trailingSlash: 'always',
  vite: {
    plugins: [skipDuckdbSourceMaps()],
    optimizeDeps: {
      // Prepare dependencies used by lazy-loaded tools before serving pages.
      // Late discovery can otherwise invalidate a module URL already in use.
      include: ['exifreader', '@pdf-lib/upng', 'libheif-js', 'pdf-lib', 'pdfjs-dist', '@duckdb/duckdb-wasm', 'xlsx'],
    },
  },
});

# KEYCASE.STORE model SEO pages: implementation foundation

Status: isolated planning commit only. This branch is not deployed and does not change the live site.

## Goal
Create useful, indexable landing pages for phone models that KEYCASE.STORE genuinely supports, targeting natural searches such as:
- [phone model] crystal clear cover
- [phone model] transparent back cover
- [phone model] anti-yellow cover
- [phone model] MagSafe / non-MagSafe cover

The homepage should remain visually unchanged. Model pages should be reachable by direct URL and XML sitemap, without adding a large model directory to the homepage.

## Confirmed current implementation
- The production site is a Cloudflare Worker serving static assets; `worker.js` currently forwards requests to `env.ASSETS.fetch(request)`.
- `index.html` contains the Crystal Clear selector and a `CRYSTAL_PHONE_MODELS` catalog with 22 brand entries, plus a Supabase `site_settings.settings.crystal_phone_models` extension for custom models.
- The selector asks the shopper to choose MagSafe / Non-Mag first, then brand and model.
- The existing product lookup uses active Supabase products and matches the selected phone model against `compatible_models`, `mobile_models`, or `model`; it also treats an explicit `All models` entry as universal.
- `robots.txt` already publishes `/sitemap.xml`. The current sitemap lists only the homepage, `/crystal-clear`, and `/anti-yellow`.
- Search Console is connected to the KEYCASE.STORE OpenSEO project.

## Data issue to resolve before generating indexable model pages
A read-only query of the connected `Keycase.store` Supabase project returned only two active Crystal Clear-related product rows:
- ID 70, Crystal Clear Cover, ₹199: no brand, no compatible models, no mobile models, and no MagSafe value.
- ID 82, Anti yellow, ₹399: brand `All models`, compatible/mobile models `All models`, and no MagSafe value.
Both rows currently report stock and stock_quantity as zero.

This does not prove the physical covers are unavailable. It does mean the product database does not currently identify the individual model coverage or the MagSafe split. The website's selector list is not evidence that a model-specific product is configured. Do not generate thousands of indexable pages from the selector list alone.

## Safe implementation design
1. Keep the homepage and existing checkout flow unchanged.
2. Build a server-rendered page template for `/covers/{brand}/{model}` with a unique title, H1, concise description, compatibility statement, product photo, current price, and clear variant choices.
3. Populate pages only from an approved model-to-product compatibility source. A page must not claim MagSafe, Non-MagSafe, stock, delivery coverage, or anti-yellow features unless the active product data confirms it.
4. Link the page's purchase action into the existing product selector with brand/model preselected; preserve the current MagSafe-first interaction and checkout handlers.
5. Add only verified, useful model URLs to the sitemap and provide contextual internal links from the relevant category pages. Keep model-page links out of the homepage layout.
6. Return a real not-found response for unknown or unsupported model slugs; do not create thin placeholder pages.
7. Test a small representative set across brands, both cover types, mobile layout, canonical URLs, structured data, sitemap, and the full cart-to-Cashfree path before requesting approval to merge/deploy.

## Scope boundary
No production files, Supabase rows, payment functions, Cloudflare settings, or Search Console settings have been changed by this planning commit. No live deployment has been started.

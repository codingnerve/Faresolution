# Faresolution

Faresolution is a business software discovery and comparison site: a directory
of products by category and industry, side-by-side comparisons, alternatives,
buying guides and research. This repository is the **showcase build**: the
public site running on typed demonstration data inside a single Next.js app.
The catalogue is static demo data. On top of it there is a **demo checkout**
(cart, checkout, simulated payment, confirmation) and a password-protected
**demo admin** for looking at those test orders, backed by a JSON file on the
server's disk. It is not a payment processor or a database: no money moves and
nothing is delivered. There are no visitor or vendor accounts and no review
collection yet. Every product has no rating and no reviews, prices are shown
only where the data states one, and the site says so wherever it matters
("No reviews yet", "Not verified", "Price on request", and a demonstration-data
notice).

## Quick start

Requirements: Node.js 20.9 or later (Next.js 16 minimum; developed on Node 22)
and npm. No database or external services are needed. The public site and the
demo checkout run with no environment variables; the demo admin needs three
(see [Demo checkout and admin](#demo-checkout-and-admin)).

```bash
npm install
npm run dev          # http://localhost:3000
```

Production build and server:

```bash
npm run build
npm run start        # or: npx next start -p 3100
```

Checks (the "gate" every change should pass):

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # vitest run (unit, integrity and rendering tests)
npm run build
```

## Demo checkout and admin

```
/cart                       The cart, kept in this browser
/checkout                   Contact and billing details, payment method
/checkout/pay/[orderId]     Pay with a test card, or simulate a PayPal/Razorpay result
/order-confirmation/[id]    Printable record, marked as a test transaction
/admin/login                Admin sign-in
/admin                      Order stats
/admin/orders[/orderId]     Search and filter orders; confirm or fail pending payments; mark paid ones delivered
```

Placing an order saves the name, email address, phone number and billing
address on the server in `.data/orders.json` (gitignored). The checkout never
asks for real card, bank or password details, no payment provider is contacted,
and prices are demo prices worked out by `lib/orders/pricing.ts`, not vendor
quotes. Where a product has no published US dollar starting price, the amount is
a sample, labelled "Sample price" by "Add to cart" and on the cart, checkout,
payment and order pages. The coupon code `DEMO10` takes 10% off.

A card order's payment page has a card form that accepts only these publicly
known test numbers, with any expiry date from this month on, security code `123`
and any cardholder name without numerals:

| Number | Brand | Result |
| ------ | ----- | ------ |
| 4242 4242 4242 4242 | Visa | succeeds |
| 5555 5555 5555 4444 | Mastercard | succeeds |
| 4000 0000 0000 0002 | Visa | declined |
| 5105 1051 0510 5100 | Mastercard | pending |

What is typed there stays in the browser and is never sent or stored: the page
sends only the order id and the matched card's outcome
(`lib/payments/test-cards.ts`, `components/checkout/CardPaymentForm.tsx`).

The store keeps at most 500
orders (the oldest unpaid ones are dropped first, then the oldest others) and
one order takes at most 10 simulated payments (the admin can still settle a
pending one).

To configure, copy `.env.example` to `.env.local` (gitignored) and fill it in:

| Variable | Purpose |
| -------- | ------- |
| `ADMIN_USERNAME` | Admin user name |
| `ADMIN_PASSWORD` | Admin password |
| `ADMIN_SESSION_SECRET` | Signs the session cookie; **at least 32 characters** |
| `DEMO_PAYMENT_FORCE_OUTCOME` | Optional, for testing: `success`, `failure` or `pending` overrides the outcome the payment page asks for |
| `ORDERS_DATA_DIR` | Optional: directory for `orders.json` (default `.data` under the directory the server is started from) |

If any of the three admin variables is missing, or the secret is shorter than
32 characters, admin login refuses ("Admin login is not configured."). Without
a usable secret no existing session is accepted either. There are no default
credentials. Next.js expands `$` in
`.env` files, so write a literal dollar sign as `\$`.

The order store assumes a **single Node process** (no pm2 cluster mode): it is
one JSON file guarded by an in-process lock. Before putting it on a server,
read [Running the demo checkout on a server](#running-the-demo-checkout-on-a-server).

### Route smoke test

`scripts/smoke.mjs` requests paths from a running server and fails unless each
answers with the expected status and, for 200s, contains an `<h1`.

```bash
npx next start -p 3100                         # in another terminal
node scripts/smoke.mjs / /software /compare /cart   # given paths
node scripts/smoke.mjs --sitemap               # every URL in /sitemap.xml
node scripts/smoke.mjs --expect 404 /products/nope /compare/a-vs-a
node scripts/smoke.mjs --base https://example.com --sitemap
```

With `--sitemap`, a URL also fails if the page carries a `noindex` robots tag,
and titles over 60 characters are reported as warnings. Redirects are not
followed.

On Windows, run it from PowerShell. In Git Bash, MSYS rewrites arguments that
start with `/` into file paths (`/software` becomes `C:/Program Files/Git/software`),
so prefix the command: `MSYS_NO_PATHCONV=1 node scripts/smoke.mjs /software`.
Stopping `next start` on Windows can leave a node process holding the port;
stop it by port if the next start fails.

## Project structure

```
app/                  Routes (App Router). Pages are server components.
  page.tsx            Home
  software/           Directory (+ trending, new, free, top-rated)
  categories/         Category index and /categories/[slug]
  products/[slug]/    Product profile; tabs are sub-routes (reviews, features,
                      pricing, alternatives, integrations, screenshots, faq)
  compare/            Comparison picker and /compare/[slug] (a-vs-b, up to 4)
  alternatives/       Alternatives index and /alternatives/[product]
  industries/         Industry index and /industries/[slug]
  blog/ guides/ best-software/ research/ software-buying-guides/
                      Editorial sections, each with /[slug] articles
  resources/          Hub for the editorial sections
  reviews/            How reviews will work, placeholder latest/helpful
                      listings, and /reviews/write/[product] (local draft only)
  review-guidelines/ review-verification/
                      Review guidelines and the planned verification process
  vendors/            Vendor programme pages (plans, register interest, claim
                      a listing, resources, success stories)
  saved/              Products saved in this browser
  cart/ checkout/ order-confirmation/
                      Demo cart, checkout, simulated payment and order record
  admin/              Demo admin: sign-in, order stats, order list and detail
  about/ contact/ privacy/ terms/ refund-policy/
  design/             Internal component reference (development only)
  sitemap.ts robots.ts not-found.tsx error.tsx layout.tsx
components/           UI by area (layout, directory, product, compare,
                      editorial, forms, home, ui primitives, ...)
lib/
  data/               The data layer (see below)
  route-guards.ts     Existence checks for dynamic routes (used by proxy.ts)
  seo.ts sitemap.ts jsonld.ts
                      Metadata helpers, sitemap/robots entries, JSON-LD
  search/             Client-safe search index with typo tolerance
  directory/ compare/ alternatives/ categories/ industries/ products/
                      Page data and pure logic for each area (tested)
  storage.ts submissions.ts validation.ts
                      localStorage lists that never throw, local form
                      submissions, zod schemas
  cart/ orders/ payments/ admin/
                      Browser cart, demo order store and Server Actions,
                      payment simulator, admin session and sign-in
proxy.ts              Real 404s and canonical redirects (see below)
scripts/smoke.mjs     Route smoke test
```

### Data layer: the API swap point

Pages and components read data only through the async accessors in
`lib/data/index.ts` (`getProducts`, `getProduct`, `getCategoryTree`,
`getArticle`, ...). They never import the content arrays. Accessors return
`null` or `[]` for unknown input, and returned objects are shared read-only
references.

The content itself lives in `lib/data/content/` (products, categories,
industries, features, integrations, vendors, comparisons, vendor plans
(`plans.ts`), authors and articles, the last split across the
`articles-<section>.ts` files (written with the block constructors in
`article-blocks.ts`) and assembled in `articles.ts`), typed by `lib/data/types.ts`. `lib/data/content/slugs.ts` holds
slug-only lists so the proxy bundle stays small.

To move to a real API, reimplement the functions in `lib/data/index.ts` against
it, keeping their signatures. Nothing else should need to change, except
`lib/data/content/slugs.ts` (the route guards need a fast existence check; see
below) and the build-time `generateStaticParams` lists.

### Real 404s for unknown slugs (R12)

With `cacheComponents: true`, a page's `notFound()` for a slug that was not
prerendered runs after the response has started, so the first response would
be a 200 with a `noindex` tag. `proxy.ts` checks every dynamic route first,
using the table in `lib/route-guards.ts`, and returns a true 404 for unknown
slugs. It also issues real 308 redirects to canonical URLs: comparisons in
sorted product order (`/compare/zoho-crm-vs-hubspot-crm` goes to
`/compare/hubspot-crm-vs-zoho-crm`) and needlessly percent-encoded paths.
Pages still call `notFound()` as a second line of defence.

Adding a dynamic route means adding a guard in `lib/route-guards.ts`, a
matching entry in `config.matcher` in `proxy.ts`, and tests in
`lib/route-guards.test.ts` (a test fails if the matcher does not cover every
guarded path shape).

### SEO

`lib/seo.ts` builds page metadata (canonical URL, Open Graph, robots). Titles
use the `%s | Faresolution` template and stay within 60 characters; long
category, industry and article titles have a short `seoTitle`. `app/sitemap.ts`
and `app/robots.ts` are fed by `lib/sitemap.ts`, which lists only indexable
pages: no noindex pages (empty review and screenshot tabs, comparisons that are
not editor picks, review drafts, `/saved`, the cart, checkout, order and admin
pages, and `/software/top-rated`, `/reviews/latest` and `/reviews/helpful` until
reviews open). JSON-LD comes from `lib/jsonld.ts`, with no `aggregateRating`
unless a rating is backed by reviews and no `offers` unless a price is known.

## Honesty rules the code enforces

These are checked by tests, mainly `lib/data/integrity.test.ts`, plus the
component, JSON-LD and sitemap tests:

- Every product has `rating: null`, `reviewCount: 0` and `verified: false`;
  a price is stored only with the date it was checked and the vendor page it
  came from. The rating component shows stars only for a positive rating backed
  by at least one review, otherwise "No reviews yet".
- Unknown facts render as "Not verified", never `null`, `NaN`, `undefined` or
  `0.0`. Plans without a published price read "Price on request" and link to the
  vendor's site, and published prices cite their source. Product pages have no
  "Visit website" buttons.
- No testimonials, no invented review counts, no placeholder (lorem) text.
  Editorial shortlists are labelled as editors' picks, not rankings.
- Review-process copy is in future or planned tense: collection is not open
  and nothing is moderated or verified yet.
- Forms (newsletter, contact, review draft, vendor interest, listing claim)
  validate with zod and store entries only in this browser's localStorage,
  saying so ("This demo isn't connected to email yet ..."). They never claim
  an entry was sent, and say "saved" only when it really reached browser
  storage (otherwise "not saved"). All five share the same honeypot field.
- No emoji icons (lucide-react only), no copied brand logos (generated
  monograms from the product name and brand colour), no buttons for features
  that do not exist. Visitor and vendor sign-in, accounts and dashboards are not
  built and not linked; the demo admin is not linked from the public site.
- The cart, checkout, payment and order pages each carry a visible test notice
  (the order record's banner prints with it), sample prices are labelled, and the
  privacy, terms and about pages say what the checkout saves on the server
  (`components/company/demo-checkout-copy.test.tsx`).

## What is deferred

Not part of this build: the monorepo layout (`apps/web`, `apps/api`,
`packages/*`); a NestJS API with product and category endpoints; PostgreSQL
with Prisma; authentication, customer accounts and real vendor registration;
the vendor dashboard; an admin dashboard with product and review moderation
and a CMS (the demo admin only handles test orders); review submission,
verification and moderation, and ratings computed from reviews; Meilisearch,
Redis and BullMQ jobs; Cloudflare R2 media storage; Resend email; advertising (sponsored placements), lead capture and
vendor subscriptions and real payments; and the phase 8 work (end-to-end
testing, security hardening, performance, production deployment). Saved items,
the compare selection, the cart, the applied coupon and form entries live in
localStorage; only demo orders are stored on the server.

### Roadmap

The master prompt plans the platform in eight phases. This static showcase is
not one complete phase. It delivers most of phase 1 (design system, branding,
public navigation and homepage, but not the monorepo), the public UI of phase 3
(directory, category pages, client-side search, filters, product profiles) and
of phase 4 (comparisons and alternatives; review pages are placeholders and
nothing is rated), and the SEO part of phase 7 (metadata, sitemap, robots,
JSON-LD). The master prompt remains the reference for each phase's scope.

| Phase | Master-prompt scope | Still to do after this showcase |
| ----- | ------------------- | ------------------------------- |
| 1 | Repository setup, monorepo, design system, branding, public navigation, homepage | Move to the monorepo (`apps/web`, `apps/api`, `packages/*`) |
| 2 | Database, backend foundation, authentication, product and category APIs | NestJS API, PostgreSQL with Prisma, authentication, product and category endpoints; reimplement `lib/data/index.ts` against the API |
| 3 | Software directory, category pages, search, filters, product profiles | Serve these pages from the API; Meilisearch for search and facets, Redis caching |
| 4 | Comparisons, alternatives, reviews, ratings | Review submission, verification and moderation jobs (BullMQ on Redis); ratings computed from published reviews; review listings, rating sort and filters switched on |
| 5 | Customer accounts, vendor registration, vendor dashboard | Buyer accounts with synced saved items and comparisons; real vendor registration and listing claims; vendor dashboard (profile and fact corrections, review responses, media on Cloudflare R2); transactional email (Resend) |
| 6 | Admin dashboard, product moderation, review moderation, CMS | Admin dashboard, product and review moderation queues, CMS for taxonomy, articles and pages |
| 7 | SEO infrastructure, advertising, leads, subscriptions | Adapt the existing SEO layer to live data (per-URL `lastModified`); labelled sponsored placements, consent-based lead capture, vendor subscriptions and payments |
| 8 | Testing, security, performance, production deployment | End-to-end tests, security review (auth, rate limits, uploads), performance work (search-index payload), production deployment with environments and secrets |

## Deployment

### Vercel

Import the repository in Vercel; it detects Next.js and runs `npm run build`.
The build needs no environment variables. It prerenders every product,
category, industry, article and editor-picked comparison; `proxy.ts` runs as
the routing proxy (middleware) for the dynamic routes. The demo checkout and
admin are **not suited to Vercel** or other serverless hosts: the order store
needs a persistent, writable local disk and a single long-running process.

### Self-hosting

Any host that runs Node.js 20.9+ with a persistent disk can serve the site with
the full feature set:

```bash
npm ci
npm run build
npm run start        # listens on port 3000; npm run start -- -p 8080 to change it
```

A static export (`output: "export"`) is not an option: the proxy, redirects
and request-time comparison pages need a server.

### Running the demo checkout on a server

- **One process.** Run a single `next start`: no pm2 cluster mode and no second
  instance on the same data directory. The write lock and the failed-login
  count are held in memory.
- **Order data.** Orders are in `orders.json` in `ORDERS_DATA_DIR`, or in `.data`
  under the directory the server is started from. Set `ORDERS_DATA_DIR` to a
  directory that survives redeploys and that only the app's user can read. The
  file is plain, unencrypted JSON holding **personal data** (names, email
  addresses, phone numbers, billing addresses). The app creates the directory
  with mode `0700` and writes the file with mode `0600`; a directory that
  already exists keeps its permissions, so tighten it yourself.
- **Order limits.** The store keeps at most 500 orders (`MAX_STORED_ORDERS` in
  `lib/orders/limits.ts`). Creating one beyond that drops the oldest orders
  without a successful demo payment first, then the oldest successful ones, so
  a dropped order's links stop working and the admin totals cover only what is
  kept. An order takes at most 10 payments from the customer
  (`MAX_PAYMENT_ATTEMPTS`); settling a pending one in the admin can add one more.
- **No rate limit, no time-based deletion.** Anyone can create orders as fast
  as the server answers, which pushes older ones (waiting unpaid ones first) out
  of the store. Add a per-IP `limit_req` in nginx on `POST` requests. There is
  no button for deleting one order: to remove someone's details, stop the
  server, edit the file and start it again; check backups too, and any
  `orders.json.*.tmp` file left by a crash in mid-write.
- **Order links are secrets.** Anyone with an order's payment or confirmation
  URL can reach the customer's name, email address and billing address, and
  those URLs appear in access logs.
- **HTTPS is required in production.** The admin cookie is marked `Secure`
  under `next start`, so a browser will not keep it over plain HTTP (browsers
  commonly make an exception for `localhost`).
- **Reverse proxy.** Pass the public host through (`Host` or `X-Forwarded-Host`):
  Next.js refuses Server Actions (checkout, payment, sign-in) whose `Origin`
  does not match it.
- **Password.** Use a long random `ADMIN_PASSWORD`; its strength is not
  enforced.
- **Sessions** last 8 hours and are not tracked on the server. Logging out
  removes the cookie from that browser only, so a copied cookie keeps working
  until it expires. To revoke every session, change `ADMIN_SESSION_SECRET` and
  restart (changing the password alone does not).
- **Login throttle.** After 5 failed sign-ins in 15 minutes every sign-in is
  refused until old failures age out (a restart also clears it). The count is
  global, so anyone can lock the admin out. Add a per-IP `limit_req` in nginx
  on `POST /admin/login`, and do not rely on that path alone: Next.js also
  runs the sign-in action when it is posted to other paths, so limit `POST`
  requests generally. A rate limit slows attempts but does not rule out a
  lockout, since five are enough.
- **Access logs.** Admin order search puts the search text, often an email
  address, in the URL (`/admin/orders?q=...`). Turn off access logging for
  `/admin`, or strip query strings from it. The same URL is also sent as the
  `Referer` of requests made from that page, so keep it out of logged referrers
  too, for example with a `Referrer-Policy: strict-origin` response header on
  `/admin`.

### Environment variables

See [Demo checkout and admin](#demo-checkout-and-admin) and `.env.example`; they
are read by the running server, not baked into the build. The canonical site
origin (`https://faresolution.com`) is a constant, `SITE_URL` in
`lib/utils.ts`. Planned for later phases, none of them read by this build:

- `NEXT_PUBLIC_SITE_URL` (canonical origin per environment)
- `API_URL` (NestJS API base URL)
- `DATABASE_URL` (Postgres, used by the API)
- `REDIS_URL`, `MEILISEARCH_HOST` and `MEILISEARCH_API_KEY`
- `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`
- `RESEND_API_KEY`
- Customer auth and real payment provider keys, once those are chosen

## Known follow-ups

- Split the largest components: `components/directory/FilterPanel.tsx`,
  `components/forms/ReviewDraftForm.tsx` and the `/vendors` page; extract a
  shared `useLocalSubmissionForm` hook for the local-storage forms.
- The search index is serialised into every page; trim its payload or load it
  on demand.
- `CATALOGUE_UPDATED_AT` in `lib/sitemap.ts` is bumped by hand, and every
  catalogue URL shares that one `lastModified` date.
- Comparisons of three or four products scroll sideways inside the table at
  320px; the page itself does not scroll.
- The legal pages (`/privacy`, `/terms`) have marked placeholders for the
  operator's legal name, address, hosting details and contacts, and for the
  legal basis of demo orders.
- Demo orders have no deletion tool, time-based retention or rate limit (see
  [Running the demo checkout on a server](#running-the-demo-checkout-on-a-server)).
- The product profile's "at a glance" aside is not sticky: it is taller than
  a typical laptop viewport minus the header and tab bar, so a sticky aside
  would hide its end until the bottom of the page.
- The title of the three-product editor pick "HubSpot CRM vs Pipedrive vs
  Salesforce Sales Cloud" is 65 characters with the site suffix (the smoke
  test warns); product names are not shortened.
- The editor-picked comparisons are still named "popular" in code
  (`popularComparisons`, `getPopularComparisons`, `PopularComparisons`,
  `isPopular`); the visible labels say "Editor-picked". Rename them when the
  data layer moves to an API.
- `/design` is an internal component reference with rating and button
  specimens on sample input. It renders only under `next dev` and answers 404
  in production builds; if it is needed in a deployed preview, gate it on an
  explicit flag rather than making it public.

## Demonstration data

All listings, vendor details, plan descriptions and editorial content are
demonstration data written for this showcase. They are based on public product
information but have not been verified with the vendors, and the site carries
a demonstration-data notice in the footer of every page and on listing and
product pages. Product names belong
to their owners; logos are generated monograms, not the vendors' marks. Do not
rely on this data for purchasing decisions.

# GEMINI.md

## Project overview

LeafSocial is a static, browser-based social application with no build system or package manifest. The pages are standalone HTML files that load Tailwind CSS, Supabase, Lucide icons, Chart.js, and other libraries from CDNs.

The repository includes:

- `index.ui` - the main LeafSocial application UI and social feed.
- `index.html` - a simpler LeafSocial entry page or alternate implementation.
- `vip.html` - the VIP, community, analytics, and feedback experience.
- `bi.html` - the business intelligence and traffic analytics page.
- `poster.html` - poster and share-link generation tools.
- `index.backup.html` - a backup copy of an earlier HTML implementation.
- `og-poster.jpg` - the social sharing poster image.
- `README.md` - the minimal project readme.

Treat `index.backup.html` as archival content unless the task explicitly asks to restore or compare it.

## Running locally

From the repository root, serve the files with a local HTTP server:

```bash
python3 -m http.server 4173
```

Then open `http://localhost:4173/index.ui`, or the relevant HTML entry page. A static server is required for normal browser and cross-origin behavior; opening files with `file://` is not reliable.

There is no npm install, build, lint, or test command.

## Architecture

- The application logic, styles, and markup are mostly embedded directly in each HTML file.
- Supabase is initialized with the browser-compatible Supabase JavaScript library and a public anonymous key.
- Supabase resources include authentication, profile and post data, storage buckets, stories, messages, feedback, security alerts, and analytics tables.
- Several pages maintain local fallback/demo state when Supabase is unavailable or a table/request fails.
- Repeated Supabase configuration and table logic appears across the standalone pages.

## Supabase and configuration

Supabase settings are currently embedded in the HTML files. Search for `SUPABASE_URL` and `SUPABASE_ANON_KEY` before changing configuration.

- Public anonymous keys are designed for browser use and must not be treated as service-role secrets.
- Never add a Supabase service-role key or any server-only credential to these files.
- Keep table names, bucket names, storage paths, and payload fields consistent across pages.
- Preserve graceful fallback behavior when Supabase or a CDN is unavailable.

## Editing guidelines

- Follow the existing inline CSS and JavaScript style in the file being edited.
- Prefer small, page-specific changes. Avoid reorganizing standalone HTML files unless the task requires it.
- Preserve responsive behavior and existing green LeafSocial visual language.
- When changing shared behavior, inspect `index.ui`, `index.html`, `vip.html`, `bi.html`, and `poster.html` for duplicated implementations.
- Do not silently replace demo/local state with network calls when offline behavior is part of the experience.
- Avoid destructive changes to `index.backup.html`.

## Validation

Before finishing, serve the changed page and check at least:

- It loads without browser console JavaScript errors.
- Desktop and narrow mobile layouts render correctly.
- Supabase-dependent features continue to work with the configured backend and still degrade safely when unavailable.
- CDN-backed styles and scripts load successfully.
- Links, form controls, authentication UI, media uploads, and navigation paths affected by the change work as expected.

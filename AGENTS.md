# Repository Guidelines

## What this is

A framework-free course catalogue site. `index.html` is the page, `css/styles.css` the styles, and `js/app.js` the browser logic. Courses live in `data/courses.csv`; `brand.md` and `market-brief.md` guide content and presentation.

## Commands

- Run locally over HTTP from the repo root: `npx http-server .` (requires Node.js and `npx`). This lets the page fetch the CSV; `file://` may block it.
- Check JavaScript syntax: `node --check js/app.js`.
- No build step or automated test runner is configured. Manually verify 20 courses, 10 per category, search, upcoming intakes, keyboard focus, and no overflow at 375px.

## Conventions

- Use plain HTML, CSS, and browser JavaScript; follow existing two-space indentation and JavaScript semicolons.
- Keep behavior in `js/app.js`, visual rules in `css/styles.css`, and course data in the CSV. Use semantic markup, accessible labels, descriptive alt text, and visible focus styles.
- Validate CSV fields and handle invalid or missing data. Keep fees data-driven; never hard-code them.
- Use short, imperative commit subjects, for example `Improve course search matching`. PRs should describe changes, checks, and screenshots for visual updates.

## Boundaries

- No framework. Never put an API key in code.
- No backend or API is configured. The course finder searches the local catalogue in the browser.
- Do not add secrets, personal data, or external services without documenting the need and configuration.


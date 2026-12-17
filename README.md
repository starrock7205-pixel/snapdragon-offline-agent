# Local Study Lab — Snapdragon Offline Copilot

Local Study Lab combines Snapdragon's offline-first study workspace with Project Evolve's Socratic practice. It is a static React/TypeScript app designed for GitHub Pages:

**Live app:** https://starrock7205-pixel.github.io/snapdragon-offline-agent/

## What it does

- Paste notes or an article, or load a UTF-8 `.txt` / `.md` file. Three editable-in-app presets cover Newtonian motion, Indian Fundamental Rights, and operating systems / edge NPUs.
- A deterministic browser-side pipeline tokenizes the source, ranks definition and emphasized-term candidates, extracts source sentences, builds cloze/multiple-choice recall questions, and links concepts that share terms.
- Review generated flashcards, take a source-grounded quiz, and practice explaining selected concepts with progressive Socratic hints and deterministic keyword/semantic-overlap feedback.
- Persist source material and the latest study set in this browser's `localStorage`; no account, API key, application server, or model download is required.
- Optional voice input uses Web Speech only when the browser explicitly supports on-device recognition (`processLocally`). Recognition language can be set to English (India), Hindi, or Telugu. If local recognition is unavailable, the app keeps voice disabled rather than sending audio to a browser service.

The parser is deliberately transparent and deterministic, not a cloud LLM. It uses sentence patterns, Markdown emphasis, capitalization, term frequency, and local lexical overlap; source quality affects extraction quality.

## Develop and verify

Requires Bun and a recent Node.js runtime.

```sh
bun install
bun run dev
bun run lint
bun run test
bun run build
```

`vite.config.ts` uses `base: './'` so generated assets resolve under the repository path. Pushing to `main` runs `.github/workflows/pages.yml`, which type-checks, tests, builds, and deploys `dist` to GitHub Pages. Enable **Settings → Pages → Build and deployment → GitHub Actions** for the repository if Pages has not been configured yet.

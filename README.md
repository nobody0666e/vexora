# VEXORA

**One Platform. Everything Connected.**

VEXORA is a bilingual (Persian/English) responsive web experience exploring a connected home for AI tools, social features, messaging and entertainment.

## Current version

This repository currently contains the first static front-end landing page:
- Responsive desktop and mobile layout
- Persian (RTL) and English (LTR) language switch
- VEXORA visual identity using red, blue and dark surfaces
- Feature areas for AI, community, entertainment, messaging and future voice/video
- Mobile navigation and in-page interactions
- Interactive workspace preview at `app.html` with Home, AI Assistant, Community and Discover views
- Demo chat interactions and local like buttons (no external AI/API or account connection yet)

> This is a front-end MVP. Authentication, user profiles, real posts, messaging, AI providers, media generation, voice/video calls and databases are not connected yet. Those require a backend and external service credentials.

## Run locally

No build step is required. Open `index.html` in a browser, or serve this folder with any static web server.

## Deploy to Cloudflare Pages

1. Open the Cloudflare dashboard and go to **Workers & Pages**.
2. Choose **Create application** → **Pages** → **Connect to Git**.
3. Select the GitHub repository `nobody0666e/vexora`.
4. Set the production branch to `main`.
5. Leave **Build command** empty.
6. Set **Build output directory** to `/` (the repository root).
7. Save and deploy.

After the first deployment, Cloudflare will provide a `*.pages.dev` address. You can add `vexora.pages.dev` as the project name if that Pages subdomain is available.

## Next development milestones

1. Extract the UI into reusable components and establish design tokens.
2. Add backend, database and secure authentication.
3. Implement profiles, feed, posts, comments and follows.
4. Connect AI features through a server-side API (never expose secret API keys in browser code).
5. Add messaging and notifications.
6. Connect secure authentication, a database and server-side APIs to the workspace.
7. Connect a real AI provider through a server-side API (keep API keys out of browser code).
8. Evaluate a cross-platform mobile app with React Native / Expo.

## License

All rights reserved unless a license is added by the project owner.

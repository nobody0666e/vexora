# VEXORA

**One Platform. Everything Connected.**

VEXORA is a bilingual (Persian/English) responsive web experience exploring a connected home for AI tools, social features, messaging and entertainment.

## Current version

This repository currently contains:
- Responsive desktop and mobile landing page
- Persian (RTL) and English (LTR) language switch
- VEXORA visual identity using red, blue and dark surfaces
- Interactive workspace preview at `app.html` with Home, AI Assistant, Community and Discover views
- Cloudflare Pages Functions API foundation
- D1 database binding named `VEXORA_DB` in production and preview
- Initial database migration at `migrations/0001_initial.sql`
- API health endpoint at `GET /api/health`

## Backend foundation

The Cloudflare D1 database is named `vexora-db` and is restricted to the EU jurisdiction.

The initial schema contains:
- `profiles`
- `posts`
- `comments`
- `follows`
- `post_likes`

The schema is a foundation only. Authentication and authorization are not implemented yet, so there are deliberately no public write endpoints for user-generated content. Do not expose profile, post, comment, follow or like mutations until a trusted identity provider and server-side authorization checks are in place.

The health endpoint checks the D1 binding and confirms that the expected tables exist. It does not expose user data.

## Current limitations

This is still an early MVP. The workspace chat is a UI demo and is not connected to a real AI provider. Authentication, user sessions, live social actions, messaging, media generation, voice/video calls and mobile apps are not implemented yet.

## Run locally

The static front-end can be opened in a browser or served with any static web server. Pages Functions and D1 require a Cloudflare-compatible local development environment and a configured D1 binding.

## Deploy to Cloudflare Pages

The production project is connected to the GitHub repository `nobody0666e/vexora` and deploys from `main`. The Pages project uses the repository root as its output directory and has a D1 binding named `VEXORA_DB`.

## Next development milestones

1. Add secure authentication and server-side session validation.
2. Add protected profile and social APIs with authorization, validation and rate limits.
3. Connect the workspace AI chat through a server-side provider integration; keep API keys out of browser code.
4. Implement messaging and notifications.
5. Build entertainment discovery features using appropriate licensed data sources.
6. Evaluate a cross-platform mobile app with React Native / Expo.

## License

All rights reserved unless a license is added by the project owner.

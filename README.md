# VEXORA

**One Platform. Everything Connected.**

VEXORA is a bilingual (Persian/English) responsive platform in active MVP development, bringing together AI tools, social features, messaging and entertainment.

## Current release

- Responsive landing page and workspace (index.html, app.html)
- Persian (RTL) and English (LTR) interface support
- Account registration, sign-in, session lookup and sign-out
- Cloudflare Pages Functions backend
- Cloudflare D1 database binding: VEXORA_DB
- Health endpoint: GET /api/health
- Social feed: GET /api/posts
- Authenticated post publishing: POST /api/posts
- Authenticated like and unlike: POST /api/posts/:id/like and DELETE /api/posts/:id/like
- Authenticated comments: GET and POST /api/posts/:id/comments
- Image/video uploads through authenticated multipart endpoint: POST /api/media
- Private media delivery with post-visibility checks: GET /api/media/:id

## Backend and data

The production D1 database is vexora-db (EU jurisdiction).

Tables: profiles, user_credentials, sessions, auth_rate_limits, posts, comments, follows and post_likes.

### Authentication

Passwords are derived with PBKDF2-SHA-256 and per-user random salts. Session tokens are random, stored as hashes in D1, and delivered using an HttpOnly, Secure, SameSite=Strict, host-only cookie. Registration and login have basic rate limits. Mutating endpoints validate the request Origin and require a valid server-side session.

### Social API

- GET /api/posts?limit=20&before=<timestamp>&beforeId=<id> returns a paginated feed with author details, like/comment counts and the current user like state.
- Public posts are visible to everyone. Followers-only posts are visible to the author and authenticated followers.
- POST /api/posts accepts JSON with body and visibility (public or followers). Post text is limited to 1-5000 characters. A signed-in user is required.
- POST /api/posts/:id/like adds the current user like.
- DELETE /api/posts/:id/like removes the current user like.
- GET /api/posts/:id/comments returns comments for posts the visitor can view.
- POST /api/posts/:id/comments creates a comment for a signed-in user; comment text is limited to 1-2000 characters.
- Post creation, likes and comments have per-user rate limits.

The workspace community view uses text-safe DOM rendering for user-generated post content. Images (JPEG, PNG, WebP, GIF) up to 20 MB and videos (MP4, WebM) up to 80 MB per file are accepted by the upload endpoint and stored through Cloudinary. A maximum of four media attachments can be added to a post. Media storage uses Cloudinary. Configure the Pages environment variables CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in both production and preview. The API secret must be stored as a secret and must never be committed to GitHub or exposed in browser code. Uploads are unavailable until these values are configured.

Profile editing, follow controls and moderation tools are not implemented yet.

## Important limitations

This is an early MVP, not a public-launch-ready social network. Email verification, password recovery, session renewal/rotation, advanced abuse prevention, moderation/reporting, comment APIs, messaging, notifications, AI provider integration, voice/video calls and native mobile apps are still pending. The authentication and social endpoints need end-to-end and security testing before public launch.

The AI chat remains a clearly labelled UI demo and does not call a live AI model.

## Deploy

The Cloudflare Pages project is connected to GitHub repository nobody0666e/vexora and deploys from main. The project uses the repository root as its output directory and binds D1 as VEXORA_DB in production and preview.

## Next milestones

1. Add comments and follow/unfollow endpoints with authorization and rate limits.
2. Add profile editing and account recovery/verification.
3. Add moderation, reporting and abuse controls.
4. Connect AI through a server-side provider integration; never expose provider keys in browser code.
5. Implement messaging and notifications.
6. Evaluate a cross-platform mobile app with React Native / Expo.

## License

All rights reserved unless a license is added by the project owner.
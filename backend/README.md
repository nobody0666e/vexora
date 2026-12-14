# VEXORA ASP.NET Core backend

This folder contains the first .NET 10 / ASP.NET Core API implementation. The API currently has a standalone SQLite-backed authentication slice; it is not yet connected to the production frontend or the existing Cloudflare D1 users.

## Current endpoints

- `GET /` identifies the API and runtime environment.
- `GET /api/version` returns the API version.
- `GET /api/health` exposes the ASP.NET Core health check endpoint.
- `POST /api/auth/register` creates an account and starts a session.
- `POST /api/auth/login` verifies credentials and starts a session.
- `GET /api/auth/me` returns the current session's user.
- `POST /api/auth/logout` revokes the current session.

Registration expects `username`, `displayName`, and `password`. Usernames must be 3–24 lowercase letters, digits, or underscores; display names must be 1–40 characters; passwords must be 12–128 characters. Login expects `username` and `password`.

Successful registration and login set the `__Host-vexora_session` cookie. It is HttpOnly, Secure, SameSite=Strict, scoped to `/`, and expires after seven days. Only a SHA-256 hash of the random session token is stored in SQLite. Passwords are derived with PBKDF2-HMAC-SHA256 using a per-user random salt and 310,000 iterations.

State-changing auth requests require an Origin header matching the request origin. The register and login endpoints share an in-memory fixed-window limit of 10 requests per minute per client IP. This is a per-process safeguard, not a distributed limiter; use a shared store or host-level protection when running multiple instances. Email verification, password reset, multi-factor authentication, and account recovery are not implemented.

## Database

The API uses SQLite. Set `VEXORA_DB_PATH` to choose the database file location. If unset, the default is `data/vexora.db` under the application base directory. The application creates the parent directory and initial schema at startup.

For persistent production hosting, mount durable storage at the configured database path and plan backups. Do not rely on an ephemeral container filesystem for user accounts.

## Build and run locally

Install the .NET 10 SDK, then run:

```bash
dotnet restore backend/Vexora.Api/Vexora.Api.csproj
dotnet run --project backend/Vexora.Api
```

The app prints its local address when it starts. The session cookie is Secure, so test authentication over HTTPS rather than plain HTTP.

## Container

A root-level `Dockerfile` builds and runs this API on port 8080:

```bash
docker build -t vexora-api .
docker run --rm -p 8080:8080 -e VEXORA_DB_PATH=/app/data/vexora.db -v vexora-data:/app/data vexora-api
```

The named volume keeps the SQLite database across container replacement.

## Continuous integration

GitHub Actions workflow `.github/workflows/dotnet-api.yml` restores, builds, and publishes the API when backend files change on `main` or in a pull request.

## Migration safety

The existing Cloudflare Pages Functions API remains the production backend for now. Cloudflare Pages does not host an ASP.NET Core server process. The .NET API needs a separate .NET-capable host, and the data layer needs a deliberate migration/connection plan before authentication, social features, or media endpoints are moved.

Do not remove or disable the existing Cloudflare Functions or D1 database until the .NET API has feature parity, automated tests, a verified data migration, and a production deployment plan.

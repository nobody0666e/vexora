# VEXORA ASP.NET Core backend

This folder contains the first .NET 10 / ASP.NET Core API scaffold.

## Current status

- Minimal API project created.
- `GET /` identifies the API scaffold.
- `GET /api/health` exposes the ASP.NET Core health check endpoint.
- The existing Cloudflare Pages Functions API remains the production backend for now.

## Migration safety

Do not remove or disable the existing Cloudflare Functions or D1 database yet. Cloudflare Pages does not host an ASP.NET Core server process. The .NET API needs a separate .NET-capable host, and the data layer needs a deliberate migration/connection plan before authentication, social features, or media endpoints are moved.

## Local development

Install the .NET 10 SDK, then run:

```bash
dotnet run --project backend/Vexora.Api
```

The app prints its local HTTP address when it starts.

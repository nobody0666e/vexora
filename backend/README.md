# VEXORA ASP.NET Core backend

This folder contains the first .NET 10 / ASP.NET Core API scaffold.

## Endpoints

- `GET /` identifies the API and runtime environment.
- `GET /api/version` returns the API version.
- `GET /api/health` exposes the ASP.NET Core health check endpoint.

## Build and run locally

Install the .NET 10 SDK, then run:

```bash
dotnet restore backend/Vexora.Api/Vexora.Api.csproj
dotnet run --project backend/Vexora.Api
```

The app prints its local HTTP address when it starts.

## Container

A root-level `Dockerfile` builds and runs this API on port 8080:

```bash
docker build -t vexora-api .
docker run --rm -p 8080:8080 vexora-api
```

## Continuous integration

GitHub Actions workflow `.github/workflows/dotnet-api.yml` restores, builds, and publishes the API whenever backend files change on `main` or in a pull request.

## Migration safety

The existing Cloudflare Pages Functions API remains the production backend for now. Cloudflare Pages does not host an ASP.NET Core server process. The .NET API needs a separate .NET-capable host, and the data layer needs a deliberate migration/connection plan before authentication, social features, or media endpoints are moved.

Do not remove or disable the existing Cloudflare Functions or D1 database yet.

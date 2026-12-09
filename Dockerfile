# Build and run the VEXORA ASP.NET Core API with .NET 10.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/Vexora.Api/Vexora.Api.csproj backend/Vexora.Api/
RUN dotnet restore backend/Vexora.Api/Vexora.Api.csproj
COPY . .
RUN dotnet publish backend/Vexora.Api/Vexora.Api.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
EXPOSE 8080
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Vexora.Api.dll"]

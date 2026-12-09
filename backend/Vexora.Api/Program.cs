var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHealthChecks();

var app = builder.Build();

app.MapGet("/", () => Results.Ok(new
{
    name = "VEXORA API",
    status = "scaffold",
    framework = ".NET 10",
    environment = app.Environment.EnvironmentName
}));

app.MapGet("/api/version", () => Results.Ok(new
{
    application = "VEXORA API",
    version = "0.1.0",
    framework = ".NET 10"
}));

app.MapHealthChecks("/api/health");

app.Run();

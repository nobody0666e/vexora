var builder = WebApplication.CreateBuilder(args);

builder.Services.AddHealthChecks();

var app = builder.Build();

app.MapGet("/", () => Results.Ok(new
{
    name = "VEXORA API",
    status = "scaffold",
    framework = ".NET 10"
}));

app.MapHealthChecks("/api/health");

app.Run();

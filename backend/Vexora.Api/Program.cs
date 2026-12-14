using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.Sqlite;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddHealthChecks();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

var dbPath = Environment.GetEnvironmentVariable("VEXORA_DB_PATH")
    ?? Path.Combine(AppContext.BaseDirectory, "data", "vexora.db");
Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(dbPath))!);
var connectionString = new SqliteConnectionStringBuilder { DataSource = dbPath }.ToString();

await using (var db = new SqliteConnection(connectionString))
{
    await db.OpenAsync();
    var command = db.CreateCommand();
    command.CommandText = """
        PRAGMA journal_mode=WAL;
        PRAGMA foreign_keys=ON;
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL COLLATE NOCASE UNIQUE,
            display_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            password_salt TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
            token_hash TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
        """;
    await command.ExecuteNonQueryAsync();
}

var app = builder.Build();
app.UseRateLimiter();
const string CookieName = "__Host-vexora_session";
const int Iterations = 310_000;
var jsonOptions = new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web);

bool SameOrigin(HttpRequest request)
{
    var origin = request.Headers.Origin.ToString();
    return Uri.TryCreate(origin, UriKind.Absolute, out var parsed)
        && parsed.GetLeftPart(UriPartial.Authority).Equals(
            $"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase);
}

string HashToken(string token) =>
    Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

string HashPassword(string password, byte[] salt) =>
    Convert.ToBase64String(Rfc2898DeriveBytes.Pbkdf2(
        Encoding.UTF8.GetBytes(password), salt, Iterations, HashAlgorithmName.SHA256, 32));

async Task<SqliteConnection> OpenDb()
{
    var db = new SqliteConnection(connectionString);
    await db.OpenAsync();
    return db;
}

async Task<IResult> Me(HttpRequest request)
{
    if (!request.Cookies.TryGetValue(CookieName, out var token))
        return Results.Unauthorized();
    await using var db = await OpenDb();
    await using var cmd = db.CreateCommand();
    cmd.CommandText = """
        SELECT u.id,u.username,u.display_name
        FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=$hash AND s.expires_at>$now
        """;
    cmd.Parameters.AddWithValue("$hash", HashToken(token));
    cmd.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("O"));
    await using var reader = await cmd.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return Results.Unauthorized();
    return Results.Ok(new { id = reader.GetString(0), username = reader.GetString(1), displayName = reader.GetString(2) });
}

app.MapGet("/", () => Results.Ok(new { name = "VEXORA API", status = "ready", framework = ".NET 10" }));
app.MapGet("/api/version", () => Results.Ok(new { application = "VEXORA API", version = "0.2.0", framework = ".NET 10" }));
app.MapHealthChecks("/api/health");
app.MapGet("/api/auth/me", Me);

app.MapPost("/api/auth/register", async (HttpRequest request, RegisterRequest input) =>
{
    if (!SameOrigin(request)) return Results.StatusCode(StatusCodes.Status403Forbidden);
    var username = input.Username?.Trim().ToLowerInvariant() ?? "";
    var displayName = input.DisplayName?.Trim() ?? "";
    if (!System.Text.RegularExpressions.Regex.IsMatch(username, "^[a-z0-9_]{3,24}$")
        || displayName.Length is < 1 or > 40 || input.Password is null
        || input.Password.Length is < 12 or > 128)
        return Results.BadRequest(new { error = "invalid_registration" });

    var id = Guid.NewGuid().ToString("N");
    var salt = RandomNumberGenerator.GetBytes(16);
    var hash = HashPassword(input.Password, salt);
    await using var db = await OpenDb();
    await using var cmd = db.CreateCommand();
    cmd.CommandText = """
        INSERT INTO users(id,username,display_name,password_hash,password_salt,created_at)
        VALUES($id,$username,$display,$hash,$salt,$created)
        """;
    cmd.Parameters.AddWithValue("$id", id);
    cmd.Parameters.AddWithValue("$username", username);
    cmd.Parameters.AddWithValue("$display", displayName);
    cmd.Parameters.AddWithValue("$hash", hash);
    cmd.Parameters.AddWithValue("$salt", Convert.ToBase64String(salt));
    cmd.Parameters.AddWithValue("$created", DateTimeOffset.UtcNow.ToString("O"));
    try { await cmd.ExecuteNonQueryAsync(); }
    catch (SqliteException ex) when (ex.SqliteErrorCode == 19)
    { return Results.Conflict(new { error = "username_unavailable" }); }

    var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');
    await using var session = db.CreateCommand();
    session.CommandText = "INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES($hash,$id,$expires,$created)";
    session.Parameters.AddWithValue("$hash", HashToken(token));
    session.Parameters.AddWithValue("$id", id);
    session.Parameters.AddWithValue("$expires", DateTimeOffset.UtcNow.AddDays(7).ToString("O"));
    session.Parameters.AddWithValue("$created", DateTimeOffset.UtcNow.ToString("O"));
    await session.ExecuteNonQueryAsync();
    request.HttpContext.Response.Cookies.Append(CookieName, token, new CookieOptions
    {
        HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict,
        Path = "/", MaxAge = TimeSpan.FromDays(7)
    });
    return Results.Created("/api/auth/me", new { id, username, displayName });
}).RequireRateLimiting("auth");

app.MapPost("/api/auth/login", async (HttpRequest request, LoginRequest input) =>
{
    if (!SameOrigin(request)) return Results.StatusCode(StatusCodes.Status403Forbidden);
    var username = input.Username?.Trim() ?? "";
    if (username.Length is < 3 or > 24 || input.Password is null || input.Password.Length > 128)
        return Results.Json(new { error = "invalid_credentials" }, statusCode: 401);

    await using var db = await OpenDb();
    await using var cmd = db.CreateCommand();
    cmd.CommandText = "SELECT id,username,display_name,password_hash,password_salt FROM users WHERE username=$username COLLATE NOCASE";
    cmd.Parameters.AddWithValue("$username", username);
    await using var reader = await cmd.ExecuteReaderAsync();
    if (!await reader.ReadAsync()) return Results.Json(new { error = "invalid_credentials" }, statusCode: 401);
    var id = reader.GetString(0);
    var canonicalUsername = reader.GetString(1);
    var displayName = reader.GetString(2);
    var expected = Convert.FromBase64String(reader.GetString(3));
    var salt = Convert.FromBase64String(reader.GetString(4));
    var actual = Convert.FromBase64String(HashPassword(input.Password, salt));
    if (!CryptographicOperations.FixedTimeEquals(expected, actual))
        return Results.Json(new { error = "invalid_credentials" }, statusCode: 401);
    await reader.DisposeAsync();

    var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');
    await using var session = db.CreateCommand();
    session.CommandText = "INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES($hash,$id,$expires,$created)";
    session.Parameters.AddWithValue("$hash", HashToken(token));
    session.Parameters.AddWithValue("$id", id);
    session.Parameters.AddWithValue("$expires", DateTimeOffset.UtcNow.AddDays(7).ToString("O"));
    session.Parameters.AddWithValue("$created", DateTimeOffset.UtcNow.ToString("O"));
    await session.ExecuteNonQueryAsync();
    request.HttpContext.Response.Cookies.Append(CookieName, token, new CookieOptions
    {
        HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict,
        Path = "/", MaxAge = TimeSpan.FromDays(7)
    });
    return Results.Ok(new { id, username = canonicalUsername, displayName });
}).RequireRateLimiting("auth");

app.MapPost("/api/auth/logout", async (HttpRequest request) =>
{
    if (!SameOrigin(request)) return Results.StatusCode(StatusCodes.Status403Forbidden);
    if (request.Cookies.TryGetValue(CookieName, out var token))
    {
        await using var db = await OpenDb();
        await using var cmd = db.CreateCommand();
        cmd.CommandText = "DELETE FROM sessions WHERE token_hash=$hash";
        cmd.Parameters.AddWithValue("$hash", HashToken(token));
        await cmd.ExecuteNonQueryAsync();
    }
    request.HttpContext.Response.Cookies.Delete(CookieName, new CookieOptions
    { HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = "/" });
    return Results.Ok(new { success = true });
});

app.Run();

record RegisterRequest(string? Username, string? DisplayName, string? Password);
record LoginRequest(string? Username, string? Password);

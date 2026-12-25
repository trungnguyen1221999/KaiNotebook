using System.Text.Json.Serialization;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.ErrorHandling;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Api.Realtime;
using KaiNoteBook.Application;
using KaiNoteBook.Infrastructure;
using KaiNoteBook.Infrastructure.Identity;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.AspNetCore.Mvc.Formatters;

const string FrontendCorsPolicy = "Frontend";

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

// Enums (Template, ShareRole, LinkAccess, CoverPreset...) as JSON strings
// ("Blank", not 0) — much friendlier for the frontend than raw ints.
// Plain strings (a Result's error message) go out as JSON strings too, not text/plain:
// the frontend's backendApi reads a failed response's body as a bare JSON string.
builder.Services.AddControllers(options => options.OutputFormatters.RemoveType<StringOutputFormatter>())
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

// Anything a controller doesn't answer itself comes out as problem+json (see GlobalExceptionHandler).
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAppAuthentication(builder.Configuration);
builder.Services.AddAppRateLimiting(builder.Configuration);
builder.Services.AddRealtime();

// The frontend (a different origin: different scheme/port) calls this API
// directly from the browser (e.g. the guest sign-in fetch), so it needs an
// explicit CORS allow — browsers block cross-origin fetches by default.
var frontendOrigins = FrontendOrigins.From(builder.Configuration);
builder.Services.AddSingleton(frontendOrigins);
builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCorsPolicy, policy =>
        policy.WithOrigins([.. frontendOrigins.All])
            .AllowAnyHeader()
            .AllowAnyMethod());
});

var app = builder.Build();

// Configure the HTTP request pipeline.
// First, so it covers every middleware after it.
app.UseExceptionHandler();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.UseCors(FrontendCorsPolicy);

app.UseAuthentication();
app.UseAppRateLimiting();
app.UseAuthorization();

app.MapControllers();
app.MapGet("/health", async (IServiceProvider services, CancellationToken cancellationToken) =>
    await DatabaseSetup.CanConnectAsync(services, cancellationToken) ? Results.Ok(new { status = "ok" }) : Results.StatusCode(StatusCodes.Status503ServiceUnavailable))
    .AllowAnonymous();
app.MapHub<LiveViewHub>(LiveViewHub.Path);
app.MapHub<UserHub>(UserHub.Path);

await DatabaseSetup.ApplyMigrationsIfRequestedAsync(app.Services, app.Configuration);

app.Run();

using System.Text.Json.Serialization;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Application;
using KaiNoteBook.Infrastructure;

const string FrontendCorsPolicy = "Frontend";

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.

// Enums (Template, ShareRole, LinkAccess, CoverPreset...) as JSON strings
// ("Blank", not 0) — much friendlier for the frontend than raw ints.
builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAppAuthentication(builder.Configuration);

// The frontend (a different origin: different scheme/port) calls this API
// directly from the browser (e.g. the guest sign-in fetch), so it needs an
// explicit CORS allow — browsers block cross-origin fetches by default.
builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCorsPolicy, policy =>
        policy.WithOrigins(builder.Configuration[AppSettings.Frontend.Origin]
                ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Frontend.Origin}"))
            .AllowAnyHeader()
            .AllowAnyMethod());
});

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.UseCors(FrontendCorsPolicy);

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

using System.Security.Claims;
using System.Threading.RateLimiting;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.RateLimiting;

/// <summary>
/// <see cref="IGuestSignupLimiter"/> in memory: each network address may create a few guest accounts an hour, and all
/// addresses together a larger number, so neither one client nor a swarm can fill the database with guests.
/// </summary>
public sealed class GuestSignupLimiter : IGuestSignupLimiter, IDisposable
{
    private readonly bool _enabled;
    private readonly PartitionedRateLimiter<string> _limiter;

    public GuestSignupLimiter(RateLimitingOptions options)
    {
        _enabled = options.Enabled;
        _limiter = PartitionedRateLimiter.CreateChained(
            PartitionedRateLimiter.Create<string, string>(client => RateLimitPartition.GetFixedWindowLimiter(client, _ => RateLimitingExtensions.Window(options.GuestSignupPerClient))),
            PartitionedRateLimiter.Create<string, string>(_ => RateLimitPartition.GetFixedWindowLimiter("all", _ => RateLimitingExtensions.Window(options.GuestSignupInTotal))));
    }

    public bool TryAcquire(string clientKey)
    {
        if (!_enabled) return true;
        using var lease = _limiter.AttemptAcquire(clientKey);
        return lease.IsAcquired;
    }

    public void Dispose() => _limiter.Dispose();
}

public static class RateLimitingExtensions
{
    private const string TooFast = "You're going too fast. Please wait a moment and try again.";

    /// <summary>
    /// Registers the limits from the "RateLimiting" section of appsettings.json. Behind a proxy the caller's address is the
    /// proxy's unless forwarded headers are on (see docs/deployment.md), so everyone would share one allowance.
    /// </summary>
    public static IServiceCollection AddAppRateLimiting(this IServiceCollection services, IConfiguration configuration)
    {
        var limits = configuration.GetSection(AppSettings.RateLimiting.Section).Get<RateLimitingOptions>() ?? new RateLimitingOptions();
        limits.Validate();

        services.AddSingleton(limits);
        services.AddSingleton<IGuestSignupLimiter>(provider => new GuestSignupLimiter(provider.GetRequiredService<RateLimitingOptions>()));
        if (!limits.Enabled) return services;

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (context, cancellationToken) =>
            {
                var response = context.HttpContext.Response;
                response.StatusCode = StatusCodes.Status429TooManyRequests;
                var message = TooFast;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    var seconds = Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds));
                    response.Headers.RetryAfter = seconds.ToString();
                    message = $"You're going too fast. Please try again in {FormatWait(seconds)}.";
                }

                await response.WriteAsJsonAsync(message, cancellationToken);
            };

            options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(
                context => RateLimitPartition.GetFixedWindowLimiter(CallerOf(context), _ => Window(limits.AnyRequest)));

            AddPolicy(options, RateLimitPolicies.Ai, limits.Ai);
            AddPolicy(options, RateLimitPolicies.Create, limits.Create);
            AddPolicy(options, RateLimitPolicies.Transcribe, limits.Transcribe);
            AddPolicy(options, RateLimitPolicies.Documents, limits.Documents);
            AddPolicy(options, RateLimitPolicies.RunTask, limits.RunTask);
            AddPolicy(options, RateLimitPolicies.SignIn, limits.SignIn);
            AddPolicy(options, RateLimitPolicies.Invite, limits.Invite);
            AddPolicy(options, RateLimitPolicies.Track, limits.Track);
        });

        return services;
    }

    /// <summary>After authentication, so a signed-in caller is counted as themselves; before authorization, so probing without a token is limited too.</summary>
    public static WebApplication UseAppRateLimiting(this WebApplication app)
    {
        if (app.Services.GetRequiredService<RateLimitingOptions>().Enabled) app.UseRateLimiter();
        return app;
    }

    internal static FixedWindowRateLimiterOptions Window(RateLimitRule rule) => new()
    {
        PermitLimit = rule.Permits,
        Window = rule.Window,
        QueueLimit = 0,
    };

    private static void AddPolicy(RateLimiterOptions options, string name, RateLimitRule rule) =>
        options.AddPolicy(name, context => RateLimitPartition.GetFixedWindowLimiter($"{name}:{CallerOf(context)}", _ => Window(rule)));

    private static string CallerOf(HttpContext context) =>
        context.User.FindFirstValue(ClaimTypes.NameIdentifier) is { } id
            ? $"user:{id}"
            : $"ip:{context.Connection.RemoteIpAddress?.ToString() ?? "unknown"}";

    /// <summary>The caller's network address, for the guest sign-up limit.</summary>
    public static string ClientKey(HttpContext context) => context.Connection.RemoteIpAddress?.ToString() ?? "unknown";

    private static string FormatWait(int seconds) => seconds switch
    {
        < 60 => $"{seconds} second{(seconds == 1 ? "" : "s")}",
        < 3600 => $"{(seconds + 59) / 60} minute{((seconds + 59) / 60 == 1 ? "" : "s")}",
        _ => $"{(seconds + 3599) / 3600} hour{((seconds + 3599) / 3600 == 1 ? "" : "s")}",
    };
}

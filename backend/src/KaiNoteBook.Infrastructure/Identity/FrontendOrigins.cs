using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Infrastructure.Identity;

/// <summary>
/// The web addresses allowed to use the API from a browser. <c>Frontend:Origin</c> is the main one (it goes in emails and payment return
/// links); <c>Frontend:AllowedOrigins</c> lists more, such as <c>http://localhost:3000</c>, so one API can serve a deployed site and a
/// developer's local one. They are allowed through CORS, and a Google sign-in returns to whichever of them it started from.
/// </summary>
public sealed class FrontendOrigins
{
    private readonly HashSet<string> _allowed;
    private readonly string _callbackPath;

    private FrontendOrigins(string primary, IEnumerable<string> allowed, string callbackPath)
    {
        Primary = primary;
        _allowed = new HashSet<string>(allowed, StringComparer.OrdinalIgnoreCase) { primary };
        _callbackPath = callbackPath;
    }

    /// <summary>The main address, without a trailing slash.</summary>
    public string Primary { get; }

    /// <summary>Every allowed address, the main one included.</summary>
    public IReadOnlyCollection<string> All => _allowed;

    /// <summary>Reads the settings. Throws when the main origin is missing, so a misconfigured API stops at start.</summary>
    public static FrontendOrigins From(IConfiguration configuration)
    {
        var primary = Normalize(configuration[AppSettings.Frontend.Origin])
            ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Frontend.Origin}");

        var extra = (configuration.GetSection(AppSettings.Frontend.AllowedOrigins).Get<string[]>() ?? [])
            .Select(Normalize)
            .Where(o => o is not null)
            .Select(o => o!);

        var callback = configuration[AppSettings.Frontend.CallbackUrl];
        var path = Uri.TryCreate(callback, UriKind.Absolute, out var uri) ? uri.AbsolutePath : "/auth/callback";
        return new FrontendOrigins(primary, extra, path);
    }

    /// <summary>The address as an origin (scheme, host and port, no path or trailing slash), or null if it isn't a web address.</summary>
    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || !Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri)) return null;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return null;
        return uri.GetLeftPart(UriPartial.Authority);
    }

    /// <summary>The allowed origin that <paramref name="value"/> names, or null when it isn't allowed.</summary>
    public string? Match(string? value) => Normalize(value) is { } origin && _allowed.Contains(origin) ? origin : null;

    /// <summary>Where a Google sign-in that started at <paramref name="origin"/> is sent back to.</summary>
    public string CallbackUrl(string origin) => origin + _callbackPath;
}

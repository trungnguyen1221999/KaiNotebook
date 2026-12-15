using System.Text.RegularExpressions;

namespace KaiNoteBook.Application.Visitors;

/// <summary>What a visitor is doing, judged from the page they are on.</summary>
public enum VisitorActivity
{
    Browsing,
    InNotebook,
    OnPricing,
}

/// <summary>The rules for which visits count and how a page or referrer is recorded. Nothing personal is ever kept: a notebook's id is replaced, a query string dropped.</summary>
public static partial class VisitorRules
{
    public const int MaxPathLength = 200;
    public const int MaxReferrerLength = 100;

    public const string NotebookPrefix = "/notebooks/";
    public const string PricingPath = "/dashboard/pricing";
    public const string BillingPrefix = "/dashboard/settings/billing";

    private static readonly string[] IgnoredPrefixes = ["/admin", "/api", "/_next"];

    [GeneratedRegex(@"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", RegexOptions.IgnoreCase)]
    private static partial Regex GuidPattern();

    [GeneratedRegex(@"bot|crawl|spider|slurp|headless|lighthouse|preview|monitor|uptime|pingdom|curl|wget|python|java/|go-http|httpclient|okhttp|axios|node-fetch|scrapy|facebookexternalhit|embedly", RegexOptions.IgnoreCase)]
    private static partial Regex BotPattern();

    /// <summary>Robots and scripts, and anything that does not say what it is. They are not visitors.</summary>
    public static bool IsBot(string? userAgent) => string.IsNullOrWhiteSpace(userAgent) || BotPattern().IsMatch(userAgent);

    /// <summary>
    /// The page as it is recorded: no query or fragment, ids replaced by <c>:id</c> (so <c>/notebooks/:id</c>, never a particular notebook),
    /// at most <see cref="MaxPathLength"/> characters. Null for anything that is not a page of the site or that should not be counted
    /// (the admin area, the API, framework files).
    /// </summary>
    public static string? NormalizePath(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return null;
        var end = path.IndexOfAny(['?', '#']);
        var clean = (end >= 0 ? path[..end] : path).Trim();
        if (clean.Length == 0 || clean[0] != '/' || clean.StartsWith("//", StringComparison.Ordinal)) return null;
        if (clean.Any(char.IsControl) || clean.Contains(' ')) return null;
        if (IgnoredPrefixes.Any(p => clean.Equals(p, StringComparison.OrdinalIgnoreCase) || clean.StartsWith(p + "/", StringComparison.OrdinalIgnoreCase))) return null;

        clean = GuidPattern().Replace(clean, ":id");
        if (clean.Length > 1) clean = clean.TrimEnd('/');
        return clean.Length > MaxPathLength ? clean[..MaxPathLength] : clean;
    }

    /// <summary>
    /// The site a visitor came from, as a host only ("google.com"), or null for no referrer, an unreadable one, or the site itself
    /// (<paramref name="ownHost"/>), which is just moving between pages.
    /// </summary>
    public static string? ReferrerHost(string? referrer, string? ownHost)
    {
        if (string.IsNullOrWhiteSpace(referrer) || !Uri.TryCreate(referrer.Trim(), UriKind.Absolute, out var uri)) return null;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return null;

        var host = StripWww(uri.Host.ToLowerInvariant());
        if (ownHost is not null && host == StripWww(ownHost.ToLowerInvariant())) return null;
        return host.Length > MaxReferrerLength ? host[..MaxReferrerLength] : host;
    }

    public static VisitorActivity ActivityOf(string path)
    {
        if (path.StartsWith(NotebookPrefix, StringComparison.Ordinal)) return VisitorActivity.InNotebook;
        if (path == PricingPath || path.StartsWith(BillingPrefix, StringComparison.Ordinal)) return VisitorActivity.OnPricing;
        return VisitorActivity.Browsing;
    }

    private static string StripWww(string host) => host.StartsWith("www.", StringComparison.Ordinal) ? host[4..] : host;
}

using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Text.Json;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Geo;

/// <summary>No location service is set up: visits are counted without a place.</summary>
internal sealed class NotConfiguredGeoLocator : IGeoLocator
{
    public bool IsConfigured => false;

    public Task<GeoLocation?> LocateAsync(string? ipAddress, CancellationToken cancellationToken = default) => Task.FromResult<GeoLocation?>(null);
}

/// <summary>
/// <see cref="IGeoLocator"/> through IPinfo (ipinfo.io). It asks for city and coordinates; if the plan's quota is used up (or the token
/// may not), it falls back to the free Lite service, which knows the country only. Answers are remembered for a day, so a returning
/// address costs no request, and private addresses are never sent. Failure is quiet: the visit is counted without a place.
/// </summary>
internal sealed class IpInfoGeoLocator : IGeoLocator, IDisposable
{
    internal const string ClientName = "ipinfo";

    private static readonly TimeSpan KnownFor = TimeSpan.FromHours(24);
    private static readonly TimeSpan UnknownFor = TimeSpan.FromMinutes(10);

    private readonly IHttpClientFactory _http;
    private readonly string _token;
    private readonly ILogger<IpInfoGeoLocator> _logger;
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 20_000 });

    public IpInfoGeoLocator(IHttpClientFactory http, string token, ILogger<IpInfoGeoLocator> logger)
    {
        _http = http;
        _token = token;
        _logger = logger;
    }

    public bool IsConfigured => true;

    public async Task<GeoLocation?> LocateAsync(string? ipAddress, CancellationToken cancellationToken = default)
    {
        if (!IPAddress.TryParse(ipAddress, out var ip) || IsPrivate(ip)) return null;
        var key = ip.ToString();
        if (_cache.TryGetValue(key, out GeoLocation? cached)) return cached;

        try
        {
            var found = await LookUpAsync(key, cancellationToken);
            _cache.Set(key, found, new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = found is null ? UnknownFor : KnownFor });
            return found;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The address is deliberately not logged.
            _logger.LogWarning(ex, "Could not look up a visitor's location");
            return null;
        }
    }

    private async Task<GeoLocation?> LookUpAsync(string ip, CancellationToken cancellationToken)
    {
        var client = _http.CreateClient(ClientName);

        using (var response = await SendAsync(client, $"https://ipinfo.io/{ip}/json", cancellationToken))
        {
            if (response.IsSuccessStatusCode) return ParseCity(await response.Content.ReadAsStringAsync(cancellationToken));
            // Out of quota or no access: the country alone is still worth having. Anything else is not retried.
            if (response.StatusCode is not (HttpStatusCode.TooManyRequests or HttpStatusCode.Forbidden or HttpStatusCode.PaymentRequired)) return null;
        }

        using var lite = await SendAsync(client, $"https://api.ipinfo.io/lite/{ip}", cancellationToken);
        return lite.IsSuccessStatusCode ? ParseLite(await lite.Content.ReadAsStringAsync(cancellationToken)) : null;
    }

    private async Task<HttpResponseMessage> SendAsync(HttpClient client, string url, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        // In a header, not the address, so the token does not end up in logs.
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _token);
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        return await client.SendAsync(request, cancellationToken);
    }

    internal static GeoLocation? ParseCity(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        if (root.TryGetProperty("bogon", out var bogon) && bogon.ValueKind == JsonValueKind.True) return null;

        var code = Text(root, "country");
        if (code is not { Length: 2 }) return null;

        double? latitude = null, longitude = null;
        if (Text(root, "loc") is { } loc && loc.Split(',') is [var lat, var lon]
            && double.TryParse(lat, NumberStyles.Float, CultureInfo.InvariantCulture, out var la)
            && double.TryParse(lon, NumberStyles.Float, CultureInfo.InvariantCulture, out var lo))
        {
            latitude = la;
            longitude = lo;
        }

        return new GeoLocation(code.ToUpperInvariant(), CountryName(code), Text(root, "city"), latitude, longitude);
    }

    internal static GeoLocation? ParseLite(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var code = Text(root, "country_code");
        return code is { Length: 2 } ? new GeoLocation(code.ToUpperInvariant(), Text(root, "country") ?? CountryName(code), null, null, null) : null;
    }

    private static string? Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(value.GetString()) ? value.GetString() : null;

    private static string CountryName(string code)
    {
        try
        {
            return new RegionInfo(code).EnglishName;
        }
        catch (ArgumentException)
        {
            return code.ToUpperInvariant();
        }
    }

    /// <summary>Loopback, link-local and private ranges: nothing a location service could tell us, so nothing is sent.</summary>
    internal static bool IsPrivate(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any)) return true;

        if (ip.AddressFamily == AddressFamily.InterNetworkV6) return ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || (ip.GetAddressBytes()[0] & 0xFE) == 0xFC;

        var b = ip.GetAddressBytes();
        return b[0] == 10
            || (b[0] == 172 && b[1] is >= 16 and <= 31)
            || (b[0] == 192 && b[1] == 168)
            || (b[0] == 169 && b[1] == 254)
            || (b[0] == 100 && b[1] is >= 64 and <= 127);
    }

    public void Dispose() => _cache.Dispose();
}

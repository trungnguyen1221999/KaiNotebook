using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Commands.Integrations;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Integrations;

namespace KaiNoteBook.Infrastructure.Settings;

/// <summary>
/// <see cref="IIntegrationProbe"/>: one small, harmless request to each provider with the settings as they are now, to tell the admin whether
/// the key is accepted. Some providers count it (a YouTube call is one quota unit, a Tavily search one credit). It never throws, and no
/// message contains a key.
/// </summary>
internal sealed class ServiceProbe : IIntegrationProbe
{
    public const string ClientName = "integration-probe";

    private readonly IHttpClientFactory _http;
    private readonly IServiceSettings _settings;

    public ServiceProbe(IHttpClientFactory http, IServiceSettings settings)
    {
        _http = http;
        _settings = settings;
    }

    public async Task<IntegrationTestDto> TestAsync(string serviceId, CancellationToken cancellationToken = default)
    {
        var service = IntegrationCatalog.Find(serviceId);
        if (service is null) return new IntegrationTestDto(false, IntegrationErrors.UnknownService);

        var missing = service.Fields.FirstOrDefault(f => f.Required && _settings.Get(f.Key) is null);
        if (missing is not null) return new IntegrationTestDto(false, $"Not set up: {missing.Label} is missing.");

        try
        {
            using var request = Build(serviceId);
            using var response = await _http.CreateClient(ClientName).SendAsync(request, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            return Judge(serviceId, response.StatusCode, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            return new IntegrationTestDto(false, $"{service.Name} could not be reached.");
        }
    }

    private HttpRequestMessage Build(string serviceId)
    {
        string Get(string key) => _settings.Get(key)!;

        HttpRequestMessage Bearer(HttpMethod method, string url, string key, string? json = null)
        {
            var request = new HttpRequestMessage(method, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            if (json is not null) request.Content = new StringContent(json, Encoding.UTF8, "application/json");
            return request;
        }

        return serviceId switch
        {
            "gemini" => Bearer(HttpMethod.Get, (Get(AppSettings.Gemini.BaseUrl).TrimEnd('/')) + "/models", Get(AppSettings.Gemini.ApiKey)),
            "tavily" => Bearer(HttpMethod.Post, "https://api.tavily.com/search", Get(AppSettings.Tavily.ApiKey), """{"query":"test","max_results":1}"""),
            "youtube" => new HttpRequestMessage(HttpMethod.Get, $"https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key={Uri.EscapeDataString(Get(AppSettings.YouTube.ApiKey))}"),
            "fish-audio" => Bearer(HttpMethod.Get, "https://api.fish.audio/wallet/self/api-credit", Get(AppSettings.FishAudio.ApiKey)),
            "sendgrid" => Bearer(HttpMethod.Get, "https://api.sendgrid.com/v3/scopes", Get(AppSettings.SendGrid.ApiKey)),
            "stripe" => Bearer(HttpMethod.Get, $"https://api.stripe.com/v1/prices/{Uri.EscapeDataString(Get(AppSettings.Stripe.PriceId))}", Get(AppSettings.Stripe.SecretKey)),
            "ipinfo" => Bearer(HttpMethod.Get, "https://ipinfo.io/8.8.8.8/json", Get(AppSettings.Analytics.IpInfoToken)),
            _ => throw new InvalidOperationException("Unknown service."),
        };
    }

    private static IntegrationTestDto Judge(string serviceId, HttpStatusCode status, string body)
    {
        var code = (int)status;

        // Fish Audio: a key that may not read the account's credit is still a working key.
        if (serviceId == "fish-audio" && status == HttpStatusCode.Forbidden && body.Contains("api_key_scope_forbidden", StringComparison.Ordinal))
        {
            return new IntegrationTestDto(true, "The key is accepted (it has no permission to read the credit, which voice notes don't need).");
        }

        if (serviceId == "stripe" && status == HttpStatusCode.NotFound) return new IntegrationTestDto(false, "The key is accepted, but there is no price with that id in this Stripe account.");

        if (status == HttpStatusCode.OK) return new IntegrationTestDto(true, Detail(serviceId, body) ?? "The provider accepted the key.");
        if (status == HttpStatusCode.TooManyRequests) return new IntegrationTestDto(false, "The provider is limiting requests right now (429); try again in a moment.");
        if (code is 400 or 401 or 403) return new IntegrationTestDto(false, $"The provider rejected the key (HTTP {code}).");
        return new IntegrationTestDto(false, $"The provider answered with an error (HTTP {code}).");
    }

    /// <summary>A useful fact from a good answer: for Stripe, test or live mode and whether the price can be bought.</summary>
    private static string? Detail(string serviceId, string body)
    {
        if (serviceId != "stripe") return null;

        try
        {
            using var doc = JsonDocument.Parse(body);
            var live = doc.RootElement.TryGetProperty("livemode", out var l) && l.ValueKind == JsonValueKind.True;
            var active = doc.RootElement.TryGetProperty("active", out var a) && a.ValueKind == JsonValueKind.True;
            return $"The key is accepted ({(live ? "live" : "test")} mode). The price is {(active ? "active" : "NOT active")}.";
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

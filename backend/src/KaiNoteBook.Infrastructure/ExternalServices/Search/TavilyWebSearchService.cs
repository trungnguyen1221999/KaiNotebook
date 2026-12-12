using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Search;

/// <summary><see cref="IWebSearchService"/> backed by Tavily, a search API made for AI (<c>POST /search</c>).</summary>
public sealed class TavilyWebSearchService : IWebSearchService
{
    /// <summary>Name of the <see cref="HttpClient"/> registration; the base address, key and timeout are set there.</summary>
    public const string HttpClientName = "Tavily";

    private readonly HttpClient _client;
    private readonly ILogger<TavilyWebSearchService> _logger;

    public TavilyWebSearchService(HttpClient client, ILogger<TavilyWebSearchService> logger)
    {
        _client = client;
        _logger = logger;
    }

    public bool IsConfigured => true;

    public async Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default)
    {
        var body = new JsonObject { ["query"] = query, ["max_results"] = maxResults, ["search_depth"] = "basic" };
        HttpResponseMessage response;
        try
        {
            using var content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
            response = await _client.PostAsync("search", content, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(ex, "Tavily request failed");
            return Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.Unavailable);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogError("Tavily error {Status}", (int)response.StatusCode);
                return Result.Failure<IReadOnlyList<SearchHit>>(response.StatusCode switch
                {
                    HttpStatusCode.Unauthorized => SearchErrors.Rejected,
                    HttpStatusCode.TooManyRequests => SearchErrors.Busy,
                    (HttpStatusCode)432 or (HttpStatusCode)433 => SearchErrors.QuotaUsedUp,
                    _ => SearchErrors.Unavailable,
                });
            }

            try
            {
                using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
                var hits = new List<SearchHit>();
                if (document.RootElement.TryGetProperty("results", out var results) && results.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in results.EnumerateArray())
                    {
                        var url = Text(item, "url");
                        if (string.IsNullOrEmpty(url)) continue;
                        hits.Add(new SearchHit(Text(item, "title") ?? url, url, Text(item, "content") ?? "", HostOf(url)));
                    }
                }

                return Result.Success<IReadOnlyList<SearchHit>>(hits);
            }
            catch (JsonException ex)
            {
                _logger.LogError(ex, "Tavily returned unreadable JSON");
                return Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.Unavailable);
            }
        }
    }

    private static string? Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string? HostOf(string url) => Uri.TryCreate(url, UriKind.Absolute, out var uri) ? uri.Host.Replace("www.", "") : null;
}

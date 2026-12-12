using System.Net;
using System.Text.Json;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Search;

/// <summary><see cref="IVideoSearchService"/> backed by the YouTube Data API v3 (<c>GET /youtube/v3/search</c>).</summary>
public sealed class YouTubeVideoSearchService : IVideoSearchService
{
    /// <summary>Name of the <see cref="HttpClient"/> registration; the base address and timeout are set there.</summary>
    public const string HttpClientName = "YouTube";

    private readonly HttpClient _client;
    private readonly YouTubeOptions _options;
    private readonly ILogger<YouTubeVideoSearchService> _logger;

    public YouTubeVideoSearchService(HttpClient client, YouTubeOptions options, ILogger<YouTubeVideoSearchService> logger)
    {
        _client = client;
        _options = options;
        _logger = logger;
    }

    public bool IsConfigured => true;

    public async Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default)
    {
        var url = $"youtube/v3/search?part=snippet&type=video&safeSearch=moderate&maxResults={maxResults}&q={Uri.EscapeDataString(query)}";
        HttpResponseMessage response;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Add("x-goog-api-key", _options.ApiKey);
            response = await _client.SendAsync(request, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(ex, "YouTube request failed");
            return Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.Unavailable);
        }

        using (response)
        {
            try
            {
                using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
                var root = document.RootElement;
                if (!response.IsSuccessStatusCode) return Result.Failure<IReadOnlyList<SearchHit>>(ErrorFor(response.StatusCode, root));

                var hits = new List<SearchHit>();
                if (root.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in items.EnumerateArray())
                    {
                        if (!item.TryGetProperty("id", out var id) || Text(id, "videoId") is not { Length: > 0 } videoId) continue;
                        if (!item.TryGetProperty("snippet", out var snippet)) continue;
                        var published = Text(snippet, "publishedAt");
                        hits.Add(new SearchHit(
                            WebUtility.HtmlDecode(Text(snippet, "title") ?? videoId),
                            $"https://www.youtube.com/watch?v={videoId}",
                            WebUtility.HtmlDecode(Text(snippet, "description") ?? ""),
                            WebUtility.HtmlDecode(Text(snippet, "channelTitle") ?? ""),
                            published is null ? null : published[..Math.Min(10, published.Length)]));
                    }
                }

                return Result.Success<IReadOnlyList<SearchHit>>(hits);
            }
            catch (JsonException ex)
            {
                _logger.LogError(ex, "YouTube returned unreadable JSON ({Status})", (int)response.StatusCode);
                return Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.Unavailable);
            }
        }
    }

    private string ErrorFor(HttpStatusCode status, JsonElement root)
    {
        var reason = root.TryGetProperty("error", out var error) && error.TryGetProperty("errors", out var errors)
            && errors.ValueKind == JsonValueKind.Array && errors.GetArrayLength() > 0
            ? Text(errors[0], "reason")
            : null;
        _logger.LogError("YouTube error {Status} {Reason}", (int)status, reason);
        return reason switch
        {
            "quotaExceeded" or "dailyLimitExceeded" => SearchErrors.QuotaUsedUp,
            "keyInvalid" or "forbidden" or "accessNotConfigured" or "ipRefererBlocked" => SearchErrors.Rejected,
            _ => status == HttpStatusCode.TooManyRequests ? SearchErrors.Busy : SearchErrors.Unavailable,
        };
    }

    private static string? Text(JsonElement element, string name) =>
        element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}

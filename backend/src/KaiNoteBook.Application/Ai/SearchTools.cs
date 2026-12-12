using System.Text.Json.Nodes;
using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Application.Ai;

/// <summary>The AI's search tools: the web and YouTube. They only read; nothing on the page changes.</summary>
public sealed class SearchTools
{
    public const string WebSearch = "web_search";
    public const string YouTubeSearch = "youtube_search";

    public static readonly IReadOnlySet<string> Names = new HashSet<string> { WebSearch, YouTubeSearch };

    private const int Results = 5;
    private const int MaxQueryChars = 300;
    private const int MaxSnippetChars = 500;

    private const string QuerySchema = """
        {"type":"object","properties":{"query":{"type":"string","description":"The search query, as you would type it into the search box."}},"required":["query"]}
        """;

    private readonly IWebSearchService _web;
    private readonly IVideoSearchService _videos;

    public SearchTools(IWebSearchService web, IVideoSearchService videos)
    {
        _web = web;
        _videos = videos;
    }

    /// <summary>Only the tools that have a provider behind them.</summary>
    public IReadOnlyList<AiToolDefinition> Definitions()
    {
        var tools = new List<AiToolDefinition>();
        if (_web.IsConfigured)
            tools.Add(new AiToolDefinition(WebSearch, "Search the web for current information, news, facts, products or any page. Returns titles, links and snippets. Use it when the answer needs up-to-date or external information, then cite the links.", QuerySchema));
        if (_videos.IsConfigured)
            tools.Add(new AiToolDefinition(YouTubeSearch, "Search YouTube for videos. Returns titles, channels and watch links. Use it when the user wants videos, tutorials or talks.", QuerySchema));
        return tools;
    }

    public static string LabelOf(string name) => name == YouTubeSearch ? "Searching YouTube" : "Searching the web";

    public async Task<ToolOutcome> RunAsync(string name, string argumentsJson, CancellationToken cancellationToken)
    {
        var query = QueryOf(argumentsJson);
        if (query is null) return ToolOutcome.Failure("Give a short search query.");

        var hits = name == YouTubeSearch
            ? await _videos.SearchAsync(query, Results, cancellationToken)
            : await _web.SearchAsync(query, Results, cancellationToken);
        if (hits.IsFailure) return ToolOutcome.Failure(hits.Error!);

        var results = new JsonArray();
        foreach (var hit in hits.Value)
        {
            var item = new JsonObject { ["title"] = hit.Title, ["url"] = hit.Url, ["snippet"] = Cut(hit.Snippet) };
            if (hit.Source is not null) item[name == YouTubeSearch ? "channel" : "site"] = hit.Source;
            if (hit.Published is not null) item["published"] = hit.Published;
            results.Add(item);
        }

        return ToolOutcome.Success(new JsonObject { ["query"] = query, ["results"] = results });
    }

    private static string? QueryOf(string argumentsJson)
    {
        try
        {
            var query = (JsonNode.Parse(argumentsJson) as JsonObject)?["query"]?.GetValue<string>()?.Trim();
            return string.IsNullOrEmpty(query) ? null : query.Length > MaxQueryChars ? query[..MaxQueryChars] : query;
        }
        catch (Exception ex) when (ex is System.Text.Json.JsonException or InvalidOperationException or FormatException)
        {
            return null;
        }
    }

    private static string Cut(string text) => text.Length > MaxSnippetChars ? text[..MaxSnippetChars] + "…" : text;
}

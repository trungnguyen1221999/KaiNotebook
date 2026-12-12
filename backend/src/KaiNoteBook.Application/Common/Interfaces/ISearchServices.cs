using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>One search result: a page or video the AI can cite. <paramref name="Source"/> is the site or channel.</summary>
public sealed record SearchHit(string Title, string Url, string Snippet, string? Source = null, string? Published = null);

/// <summary>Searches the web, so the AI can answer from current information and link to its sources.</summary>
public interface IWebSearchService
{
    /// <summary>False when no provider is set up; the AI is then not offered the search tool.</summary>
    bool IsConfigured { get; }

    Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default);
}

/// <summary>Searches YouTube for videos.</summary>
public interface IVideoSearchService
{
    /// <summary>False when no provider is set up; the AI is then not offered the search tool.</summary>
    bool IsConfigured { get; }

    Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default);
}

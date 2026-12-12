using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Infrastructure.ExternalServices.Search;

/// <summary>Used when no search key is configured: the AI is simply not offered the search tool.</summary>
public sealed class NotConfiguredSearchService : IWebSearchService, IVideoSearchService
{
    public bool IsConfigured => false;

    public Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default) =>
        Task.FromResult(Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.Unavailable));
}

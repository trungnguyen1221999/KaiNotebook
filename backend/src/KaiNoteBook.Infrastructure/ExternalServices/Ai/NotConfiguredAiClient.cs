using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using System.Runtime.CompilerServices;

namespace KaiNoteBook.Infrastructure.ExternalServices.Ai;

/// <summary>Used when no Gemini key is configured: the API still starts, and AI features report that they aren't set up.</summary>
public sealed class NotConfiguredAiClient : IAiClient
{
    public bool IsConfigured => false;

    public Task<Result<string>> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken = default) =>
        Task.FromResult(Result.Failure<string>(AiErrors.NotConfigured));

    public async IAsyncEnumerable<Result<AiStreamItem>> StreamAsync(AiChatRequest request, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        await Task.CompletedTask;
        yield return Result.Failure<AiStreamItem>(AiErrors.NotConfigured);
    }
}

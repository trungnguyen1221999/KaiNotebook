using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Infrastructure.ExternalServices.Speech;

/// <summary>Used when no Fish Audio key is configured: the API still starts, and voice notes report that they aren't set up.</summary>
public sealed class NotConfiguredSpeechToTextService : ISpeechToTextService
{
    public bool IsConfigured => false;

    public Task<Result<string>> TranscribeAsync(ReadOnlyMemory<byte> wavAudio, string? language, CancellationToken cancellationToken = default) =>
        Task.FromResult(Result.Failure<string>(VoiceNoteErrors.NotConfigured));
}

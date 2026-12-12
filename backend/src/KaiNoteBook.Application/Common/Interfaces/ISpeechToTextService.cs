using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>
/// Turns recorded speech into text. Implemented in Infrastructure, wrapping whatever provider is
/// configured (Fish Audio...) — the Application layer only asks for a transcript.
/// </summary>
public interface ISpeechToTextService
{
    /// <summary>False when no provider is set up, so callers can refuse up front instead of failing mid-way.</summary>
    bool IsConfigured { get; }

    /// <summary>
    /// Transcribes one spoken phrase (a WAV file). <paramref name="language"/> is an optional ISO 639-1
    /// hint; the provider detects the language without it. Audio with no recognisable speech is an empty transcript, not an error.
    /// </summary>
    Task<Result<string>> TranscribeAsync(ReadOnlyMemory<byte> wavAudio, string? language, CancellationToken cancellationToken = default);
}

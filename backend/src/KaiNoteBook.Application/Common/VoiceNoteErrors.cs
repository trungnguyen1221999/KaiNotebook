namespace KaiNoteBook.Application.Common;

/// <summary>Limits and error messages for voice notes (speech-to-text).</summary>
public static class VoiceNoteErrors
{
    /// <summary>The browser sends 16 kHz mono 16-bit WAV phrases of at most ~20 s (about 640 KB).</summary>
    public const int MaxAudioBytes = 2 * 1024 * 1024;

    /// <summary>Anything smaller can't hold a WAV header and a sample.</summary>
    public const int MinAudioBytes = 64;

    public const string NotConfigured = "Voice notes are not configured.";
    public const string NoAudio = "No audio.";
    public const string AudioTooLarge = "Audio is too long.";
    public const string SessionInvalid = "Start a recording first.";
    public const string SessionExpired = "The recording session expired.";
    public const string Busy = "The speech service is busy.";
    public const string Unavailable = "The speech service is unavailable right now.";
    public const string CouldNotTranscribe = "Couldn't transcribe that phrase.";
}

namespace KaiNoteBook.Infrastructure.ExternalServices.Speech;

/// <summary>Settings for <see cref="FishAudioSpeechToTextService"/>, read from configuration (see <see cref="AppSettings.FishAudio"/>).</summary>
public sealed record FishAudioOptions(string ApiKey, string Model);

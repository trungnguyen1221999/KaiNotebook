namespace KaiNoteBook.Infrastructure.ExternalServices.Ai;

/// <summary>Settings for <see cref="GeminiAiClient"/>, read from configuration (see <see cref="AppSettings.Gemini"/>).</summary>
public sealed record GeminiOptions(string ApiKey, string BaseUrl, string Model);

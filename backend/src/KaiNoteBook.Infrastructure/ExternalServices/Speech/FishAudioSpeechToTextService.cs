using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Speech;

/// <summary><see cref="ISpeechToTextService"/> backed by Fish Audio's speech-to-text API (<c>POST /v1/asr</c>).</summary>
public sealed partial class FishAudioSpeechToTextService : ISpeechToTextService
{
    /// <summary>Name of the <see cref="HttpClient"/> registration; the base address, key and timeout are set there.</summary>
    public const string HttpClientName = "FishAudio";

    private readonly HttpClient _client;
    private readonly FishAudioOptions _options;
    private readonly ILogger<FishAudioSpeechToTextService> _logger;

    public FishAudioSpeechToTextService(HttpClient client, FishAudioOptions options, ILogger<FishAudioSpeechToTextService> logger)
    {
        _client = client;
        _options = options;
        _logger = logger;
    }

    public bool IsConfigured => true;

    public async Task<Result<string>> TranscribeAsync(ReadOnlyMemory<byte> wavAudio, string? language, CancellationToken cancellationToken = default)
    {
        var audio = new ByteArrayContent(wavAudio.ToArray());
        audio.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");

        // Notes want plain prose: no timestamps, "[laughter]" cues or speaker markers.
        using var form = new MultipartFormDataContent
        {
            { audio, "audio", "phrase.wav" },
            { new StringContent("true"), "ignore_timestamps" },
            { new StringContent("false"), "tag_audio_events" },
            { new StringContent("false"), "diarize" },
        };
        if (!string.IsNullOrEmpty(language)) form.Add(new StringContent(language), "language");

        using var request = new HttpRequestMessage(HttpMethod.Post, "v1/asr") { Content = form };
        // Fish Audio picks the model from a header, not the body.
        request.Headers.Add("model", _options.Model);

        HttpResponseMessage response;
        try
        {
            response = await _client.SendAsync(request, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(ex, "Fish Audio request failed");
            return Result.Failure<string>(VoiceNoteErrors.Unavailable);
        }

        using (response)
        {
            var (text, code, message) = await ReadBodyAsync(response, cancellationToken);
            if (response.IsSuccessStatusCode) return Result.Success(CleanTranscript(text));

            // Too-short or unreadable clips just mean there was nothing to write.
            if (code is "audio_too_short" or "invalid_audio") return Result.Success("");
            if (response.StatusCode == HttpStatusCode.TooManyRequests) return Result.Failure<string>(VoiceNoteErrors.Busy);

            _logger.LogError("Fish Audio ASR error {Status} {Code}: {Message}", (int)response.StatusCode, code, message);
            return Result.Failure<string>(
                response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.PaymentRequired || (int)response.StatusCode >= 500
                    ? VoiceNoteErrors.Unavailable
                    : VoiceNoteErrors.CouldNotTranscribe);
        }
    }

    private static async Task<(string Text, string? Code, string? Message)> ReadBodyAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        try
        {
            using var document = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(cancellationToken), cancellationToken: cancellationToken);
            var root = document.RootElement;
            return (StringProperty(root, "text") ?? "", StringProperty(root, "code"), StringProperty(root, "message"));
        }
        catch (JsonException)
        {
            return ("", null, null);
        }
    }

    private static string? StringProperty(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    /// <summary>Strips any speaker or event markers and normalises spacing.</summary>
    private static string CleanTranscript(string text) =>
        Whitespace().Replace(Marker().Replace(text, " "), " ").Trim();

    [GeneratedRegex(@"<\|[^|]*\|>")]
    private static partial Regex Marker();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}

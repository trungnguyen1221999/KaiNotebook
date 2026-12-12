using System.Net;
using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Common;
using Microsoft.Extensions.Logging;

namespace KaiNoteBook.Infrastructure.ExternalServices.Ai;

/// <summary>
/// <see cref="IAiClient"/> backed by Google's Gemini API, through its OpenAI-compatible Chat Completions
/// endpoint (<c>POST chat/completions</c>).
/// </summary>
public sealed class GeminiAiClient : IAiClient
{
    /// <summary>Name of the <see cref="HttpClient"/> registration; the base address, key and timeout are set there.</summary>
    public const string HttpClientName = "Gemini";

    private const string Endpoint = "chat/completions";

    private readonly HttpClient _client;
    private readonly GeminiOptions _options;
    private readonly ILogger<GeminiAiClient> _logger;

    public GeminiAiClient(HttpClient client, GeminiOptions options, ILogger<GeminiAiClient> logger)
    {
        _client = client;
        _options = options;
        _logger = logger;
    }

    public bool IsConfigured => true;

    public async Task<Result<string>> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken = default)
    {
        var body = Body(request.System, [Message(AiChatMessage.User(request.UserText, request.ImageDataUrls))], request.MaxTokens, think: true);

        HttpResponseMessage response;
        try
        {
            response = await _client.PostAsJsonAsync(Endpoint, body, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(ex, "Gemini request failed");
            return Result.Failure<string>(AiErrors.Unavailable);
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode) return Result.Failure<string>(await FailureAsync(response, cancellationToken));

            try
            {
                var reply = await response.Content.ReadFromJsonAsync<JsonNode>(cancellationToken);
                var text = reply?["choices"]?[0]?["message"]?["content"]?.GetValue<string>();
                return string.IsNullOrWhiteSpace(text) ? Result.Failure<string>(AiErrors.NothingReturned) : Result.Success(text);
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException)
            {
                _logger.LogError(ex, "Gemini returned a reply that could not be read");
                return Result.Failure<string>(AiErrors.Unavailable);
            }
        }
    }

    /// <summary>A tool call as it streams in: its name and arguments arrive in pieces.</summary>
    private sealed class CallSlot
    {
        public string Id = "";
        public string Name = "";
        public readonly StringBuilder Arguments = new();
        public JsonNode? Extra;
    }

    public async IAsyncEnumerable<Result<AiStreamItem>> StreamAsync(AiChatRequest request, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        var body = Body(request.System, [.. request.Messages.Select(Message)], request.MaxTokens, request.Think);
        body["stream"] = true;
        if (request.Tools is { Count: > 0 })
        {
            body["tools"] = new JsonArray([.. request.Tools.Select(t => (JsonNode)new JsonObject
            {
                ["type"] = "function",
                ["function"] = new JsonObject { ["name"] = t.Name, ["description"] = t.Description, ["parameters"] = JsonNode.Parse(t.ParametersJson) },
            })]);
            body["tool_choice"] = ToolChoice(request.ToolChoice ?? AiToolChoice.Auto);
        }

        using var message = new HttpRequestMessage(HttpMethod.Post, Endpoint) { Content = JsonContent.Create(body) };

        HttpResponseMessage? response = null;
        try
        {
            response = await _client.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException && !cancellationToken.IsCancellationRequested)
        {
            _logger.LogError(ex, "Gemini request failed");
        }
        if (response is null)
        {
            yield return Result.Failure<AiStreamItem>(AiErrors.Unavailable);
            yield break;
        }

        using (response)
        {
            if (!response.IsSuccessStatusCode)
            {
                yield return Result.Failure<AiStreamItem>(await FailureAsync(response, cancellationToken));
                yield break;
            }

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var reader = new StreamReader(stream);
            var wroteAnything = false;
            var calls = new List<CallSlot>();

            while (true)
            {
                string? line = null;
                var cutOff = false;
                try
                {
                    line = await reader.ReadLineAsync(cancellationToken);
                }
                catch (Exception ex) when (ex is IOException or HttpRequestException)
                {
                    _logger.LogError(ex, "Gemini stream was cut off");
                    cutOff = true;
                }
                if (cutOff)
                {
                    yield return Result.Failure<AiStreamItem>(AiErrors.Unavailable);
                    yield break;
                }
                if (line is null) break;
                if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;

                var payload = line[5..].Trim();
                if (payload == "[DONE]") break;

                JsonNode? delta = null;
                var unreadable = false;
                try
                {
                    var chunk = JsonNode.Parse(payload);
                    if (chunk?["error"] is not null) throw new JsonException($"Gemini streamed an error: {chunk["error"]}");
                    delta = chunk?["choices"]?[0]?["delta"];
                }
                catch (Exception ex) when (ex is JsonException or InvalidOperationException)
                {
                    _logger.LogError(ex, "Gemini sent a chunk that could not be read");
                    unreadable = true;
                }
                if (unreadable)
                {
                    yield return Result.Failure<AiStreamItem>(AiErrors.Unavailable);
                    yield break;
                }

                if (delta?["content"] is JsonValue content && content.TryGetValue<string>(out var piece) && piece.Length > 0)
                {
                    wroteAnything = true;
                    yield return Result.Success<AiStreamItem>(new AiStreamItem.Text(piece));
                }

                if (delta?["tool_calls"] is JsonArray toolCalls)
                {
                    foreach (var tc in toolCalls.OfType<JsonObject>())
                    {
                        var slot = SlotFor(calls, tc);
                        if (tc["id"] is JsonValue id && id.TryGetValue<string>(out var callId)) slot.Id = callId;
                        if (tc["extra_content"] is { } extra) slot.Extra = extra.DeepClone();
                        if (tc["function"]?["name"] is JsonValue name && name.TryGetValue<string>(out var callName) && callName.Length > 0)
                        {
                            var first = slot.Name.Length == 0;
                            slot.Name += callName;
                            if (first) yield return Result.Success<AiStreamItem>(new AiStreamItem.ToolStarted(slot.Name));
                        }
                        if (tc["function"]?["arguments"] is JsonValue args && args.TryGetValue<string>(out var argPiece)) slot.Arguments.Append(argPiece);
                    }
                }
            }

            var made = calls.Where(c => c.Name.Length > 0).Select((c, i) => new AiToolCall(
                c.Id.Length > 0 ? c.Id : $"call_{i}",
                c.Name,
                c.Arguments.Length > 0 ? c.Arguments.ToString() : "{}",
                c.Extra?.ToJsonString())).ToList();
            if (made.Count > 0) yield return Result.Success<AiStreamItem>(new AiStreamItem.ToolCalls(made));
            else if (!wroteAnything) yield return Result.Failure<AiStreamItem>(AiErrors.NothingReturned);
        }
    }

    /// <summary>
    /// The slot a streamed tool call belongs to. Gemini sends parallel calls whole and without an index: a new id starts a new call.
    /// </summary>
    private static CallSlot SlotFor(List<CallSlot> calls, JsonObject tc)
    {
        var id = tc["id"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        int at;
        if (tc["index"] is JsonValue i && i.TryGetValue<int>(out var index)) at = index;
        else if (id is not null && !calls.Any(c => c.Id == id)) at = calls.Count;
        else at = Math.Max(0, id is not null ? calls.FindIndex(c => c.Id == id) : calls.Count - 1);

        while (calls.Count <= at) calls.Add(new CallSlot());
        return calls[at];
    }

    private JsonObject Body(string system, JsonNode[] messages, int maxTokens, bool think)
    {
        var all = new JsonArray { new JsonObject { ["role"] = "system", ["content"] = system } };
        foreach (var m in messages) all.Add(m);
        var body = new JsonObject
        {
            ["model"] = _options.Model,
            ["max_tokens"] = maxTokens,
            ["messages"] = all,
        };
        // Kept low so replies stay quick. Thinking can't be combined with a forced tool call, so the caller can turn it off.
        if (think) body["reasoning_effort"] = "low";
        return body;
    }

    private static JsonNode ToolChoice(AiToolChoice choice) => choice.Mode == "function"
        ? new JsonObject { ["type"] = "function", ["function"] = new JsonObject { ["name"] = choice.FunctionName } }
        : choice.Mode;

    /// <summary>A chat message: plain text, or text followed by images; an assistant message also carries its tool calls.</summary>
    private static JsonNode Message(AiChatMessage m)
    {
        switch (m.Role)
        {
            case AiRole.Tool:
                return new JsonObject { ["role"] = "tool", ["tool_call_id"] = m.ToolCallId, ["content"] = m.Text };
            case AiRole.Assistant:
            {
                var assistant = new JsonObject { ["role"] = "assistant", ["content"] = m.Text.Length > 0 ? m.Text : null };
                if (m.ToolCalls is { Count: > 0 })
                {
                    assistant["tool_calls"] = new JsonArray([.. m.ToolCalls.Select(c =>
                    {
                        var call = new JsonObject
                        {
                            ["id"] = c.Id,
                            ["type"] = "function",
                            ["function"] = new JsonObject { ["name"] = c.Name, ["arguments"] = c.ArgumentsJson },
                        };
                        // Gemini's thought signature: it must come back with the call for tool use to continue.
                        if (c.ExtraJson is not null) call["extra_content"] = JsonNode.Parse(c.ExtraJson);
                        return (JsonNode)call;
                    })]);
                }
                return assistant;
            }
            default:
            {
                var user = new JsonObject { ["role"] = "user" };
                if (m.ImageDataUrls.Count == 0)
                {
                    user["content"] = m.Text;
                    return user;
                }

                var parts = new JsonArray { new JsonObject { ["type"] = "text", ["text"] = m.Text } };
                foreach (var url in m.ImageDataUrls)
                    parts.Add(new JsonObject { ["type"] = "image_url", ["image_url"] = new JsonObject { ["url"] = url } });
                user["content"] = parts;
                return user;
            }
        }
    }

    /// <summary>The message to show for a failed response (the details go to the log).</summary>
    private async Task<string> FailureAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var detail = await response.Content.ReadAsStringAsync(cancellationToken);
        _logger.LogError("Gemini error {Status}: {Detail}", (int)response.StatusCode, detail.Length > 500 ? detail[..500] : detail);
        return response.StatusCode switch
        {
            HttpStatusCode.TooManyRequests => AiErrors.Busy,
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => AiErrors.Rejected,
            // Google answers a missing or bad key with 400 rather than 401.
            HttpStatusCode.BadRequest when detail.Contains("API key", StringComparison.OrdinalIgnoreCase) => AiErrors.Rejected,
            HttpStatusCode.PaymentRequired => AiErrors.CreditsUsedUp,
            _ => AiErrors.Unavailable,
        };
    }
}

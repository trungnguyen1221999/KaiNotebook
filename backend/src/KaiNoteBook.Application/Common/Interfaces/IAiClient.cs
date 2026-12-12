using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>One request to the model: a system prompt and a single user turn, with any images shown to it (as data URLs).</summary>
public sealed record AiCompletionRequest(string System, string UserText, IReadOnlyList<string> ImageDataUrls, int MaxTokens);

/// <summary>A tool the model may call: its name, what it is for and the JSON Schema of its arguments.</summary>
public sealed record AiToolDefinition(string Name, string Description, string ParametersJson);

/// <summary>A tool call the model made. <paramref name="ExtraJson"/> is provider data that must be sent back with it (Gemini's thought signature).</summary>
public sealed record AiToolCall(string Id, string Name, string ArgumentsJson, string? ExtraJson = null);

public enum AiRole
{
    User,
    Assistant,
    Tool,
}

/// <summary>
/// One message of a conversation. An assistant message may carry the tool calls it made; a tool message answers one
/// of them (<paramref name="ToolCallId"/>) with a JSON result.
/// </summary>
public sealed record AiChatMessage(
    AiRole Role,
    string Text,
    IReadOnlyList<string> ImageDataUrls,
    IReadOnlyList<AiToolCall>? ToolCalls = null,
    string? ToolCallId = null)
{
    public static AiChatMessage User(string text, IReadOnlyList<string>? images = null) => new(AiRole.User, text, images ?? []);
    public static AiChatMessage Assistant(string text, IReadOnlyList<AiToolCall>? calls = null) => new(AiRole.Assistant, text, [], calls);
    public static AiChatMessage Tool(string toolCallId, string resultJson) => new(AiRole.Tool, resultJson, [], null, toolCallId);
}

/// <summary>How the model must treat the tools on a turn.</summary>
public sealed record AiToolChoice(string Mode, string? FunctionName = null)
{
    public static readonly AiToolChoice Auto = new("auto");
    public static readonly AiToolChoice None = new("none");
    public static readonly AiToolChoice Required = new("required");
    public static AiToolChoice Function(string name) => new("function", name);
}

/// <summary>A conversation to continue: a system prompt and the turns so far, the last one from the user (or a tool).</summary>
public sealed record AiChatRequest(
    string System,
    IReadOnlyList<AiChatMessage> Messages,
    int MaxTokens,
    IReadOnlyList<AiToolDefinition>? Tools = null,
    AiToolChoice? ToolChoice = null,
    bool Think = true);

/// <summary>One piece of a streamed reply.</summary>
public abstract record AiStreamItem
{
    /// <summary>More of the written reply.</summary>
    public sealed record Text(string Value) : AiStreamItem;

    /// <summary>The model began a tool call, so the caller can show what it is doing while the arguments are still being written.</summary>
    public sealed record ToolStarted(string Name) : AiStreamItem;

    /// <summary>The turn ended with these complete tool calls.</summary>
    public sealed record ToolCalls(IReadOnlyList<AiToolCall> Calls) : AiStreamItem;
}

/// <summary>
/// Asks an AI model for text. Implemented in Infrastructure, wrapping whatever provider is configured
/// (Gemini...) — the Application layer only knows it can ask a question and get an answer.
/// </summary>
public interface IAiClient
{
    /// <summary>False when no provider is set up, so callers can refuse up front instead of failing mid-way.</summary>
    bool IsConfigured { get; }

    /// <summary>The model's reply. Failures carry one of the <see cref="AiErrors"/> messages.</summary>
    Task<Result<string>> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// The model's turn as it is written, piece by piece. A failure ends the stream: it is the last item, and
    /// carries one of the <see cref="AiErrors"/> messages.
    /// </summary>
    IAsyncEnumerable<Result<AiStreamItem>> StreamAsync(AiChatRequest request, CancellationToken cancellationToken = default);
}

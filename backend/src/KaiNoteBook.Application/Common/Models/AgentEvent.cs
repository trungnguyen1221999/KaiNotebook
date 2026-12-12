using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>
/// One line of an AI reply as it streams to the browser (newline-delimited JSON), in the frontend's agent protocol:
/// <c>{"t":"text","v":"…"}</c>, <c>{"t":"tool","name":"…","label":"…"}</c>, <c>{"t":"op","op":{…}}</c> (a change to
/// make on the page), <c>{"t":"error","message":"…"}</c> and <c>{"t":"done"}</c>.
/// </summary>
public sealed record AgentEvent(
    [property: JsonPropertyName("t")] string Type,
    [property: JsonPropertyName("v"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Text = null,
    [property: JsonPropertyName("message"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Message = null,
    [property: JsonPropertyName("name"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Name = null,
    [property: JsonPropertyName("label"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label = null,
    [property: JsonPropertyName("op"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonNode? Op = null)
{
    public const string TextType = "text";
    public const string ToolType = "tool";
    public const string OpType = "op";
    public const string ErrorType = "error";
    public const string DoneType = "done";

    public static AgentEvent TextChunk(string text) => new(TextType, Text: text);
    public static AgentEvent ToolStep(string name, string label) => new(ToolType, Name: name, Label: label);
    public static AgentEvent Change(JsonNode op) => new(OpType, Op: op);
    public static AgentEvent Failed(string message) => new(ErrorType, Message: message);
    public static AgentEvent Done() => new(DoneType);
}

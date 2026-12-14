using System.Text.Json;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Ai;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>What the user picked on a page: its text, and images of what can't be read as text.</summary>
public sealed record SelectionRequest(string? Text, IReadOnlyList<string>? Images);
public sealed record ExplainDocumentRequest(string? Name, string? Text);
public sealed record ExplainRequest(SelectionRequest? Selection, IReadOnlyList<ExplainDocumentRequest>? Documents);

public sealed record ChatTurnRequest(string? Role, string? Content, SelectionRequest? Selection);
public sealed record ChatDocumentRequest(string? Name, string? Text, bool Truncated);
public sealed record ChatRequest(string? Mode, Guid NotebookId, Guid PageId, IReadOnlyList<ChatTurnRequest>? Messages, IReadOnlyList<ChatDocumentRequest>? Documents);

[Authorize]
[ApiController]
[Route("api/ai")]
public sealed class AiController : ControllerBase
{
    private static readonly JsonSerializerOptions EventJson = new(JsonSerializerDefaults.Web);

    private readonly ISender _sender;

    public AiController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>
    /// A one-to-three sentence note explaining what the caller selected on a page: its text, images of
    /// what can't be read as text (handwriting, drawings), and the text of any selected files.
    /// </summary>
    [HttpPost("explain")]
    [EnableRateLimiting(RateLimitPolicies.Ai)]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<ActionResult<ExplainDto>> Explain([FromBody] ExplainRequest request, CancellationToken cancellationToken)
    {
        if (request.Selection is null) return BadRequest(AiErrors.SelectionInvalid);

        var query = new ExplainSelectionQuery(
            User.GetUserId(),
            request.Selection.Text ?? "",
            request.Selection.Images ?? [],
            [.. (request.Documents ?? []).Select(d => new ExplainDocument(d.Name ?? "", d.Text ?? ""))]);
        var result = await _sender.Send(query, cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : FailureResult(result.Error);
    }

    /// <summary>
    /// Continues a chat about a page, streaming the reply as newline-delimited JSON events
    /// (<c>{"t":"text","v":"…"}</c>, then <c>{"t":"done"}</c>, or <c>{"t":"error","message":"…"}</c>). The page's content is
    /// read from the notebook. A problem found before any text is written is an ordinary error status instead.
    /// </summary>
    [HttpPost("chat")]
    [EnableRateLimiting(RateLimitPolicies.Ai)]
    [RequestSizeLimit(16 * 1024 * 1024)]
    public async Task Chat([FromBody] ChatRequest request, CancellationToken cancellationToken)
    {
        var query = new ChatWithNotebookQuery(
            request.NotebookId,
            request.PageId,
            User.GetUserId(),
            User.GetEmail(),
            request.Mode ?? "chat",
            [.. (request.Messages ?? []).Select(m => new ChatTurn(
                m.Role == "user",
                m.Content ?? "",
                m.Selection is null ? null : m.Selection.Text ?? "",
                m.Selection?.Images ?? []))],
            [.. (request.Documents ?? []).Select(d => new AttachedDocument(d.Name ?? "", d.Text ?? "", d.Truncated))]);

        await using var events = _sender.CreateStream(query, cancellationToken).GetAsyncEnumerator(cancellationToken);
        if (!await events.MoveNextAsync())
        {
            await FailureResult(AiErrors.Unavailable).ExecuteResultAsync(ControllerContext);
            return;
        }
        if (events.Current.Type == AgentEvent.ErrorType)
        {
            await FailureResult(events.Current.Message).ExecuteResultAsync(ControllerContext);
            return;
        }

        Response.ContentType = "application/x-ndjson; charset=utf-8";
        Response.Headers.CacheControl = "no-store";
        Response.Headers["X-Accel-Buffering"] = "no";
        do
        {
            await Response.WriteAsync(JsonSerializer.Serialize(events.Current, EventJson) + "\n", cancellationToken);
            await Response.Body.FlushAsync(cancellationToken);
        }
        while (await events.MoveNextAsync());
    }

    /// <summary>Maps an AI failure to a status: 400 a bad request, 404 not found, 429 busy, 503 not set up, else 502 (the model's side).</summary>
    private ObjectResult FailureResult(string? error) => error switch
    {
        AiErrors.SelectionInvalid or AiErrors.ChatInvalid => StatusCode(StatusCodes.Status400BadRequest, error),
        NotebookApplicationErrors.NotFound or NotebookApplicationErrors.PageNotFound => StatusCode(StatusCodes.Status404NotFound, error),
        AiErrors.Busy => StatusCode(StatusCodes.Status429TooManyRequests, error),
        AiErrors.NotConfigured => StatusCode(StatusCodes.Status503ServiceUnavailable, error),
        BillingApplicationErrors.GoogleRequired => StatusCode(StatusCodes.Status403Forbidden, error),
        _ when BillingApplicationErrors.IsLimit(error) => StatusCode(StatusCodes.Status402PaymentRequired, error),
        _ => StatusCode(StatusCodes.Status502BadGateway, error),
    };
}

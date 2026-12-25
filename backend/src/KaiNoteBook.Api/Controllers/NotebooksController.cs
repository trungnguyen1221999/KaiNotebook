using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Notebooks;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

public sealed record CreateNotebookRequest(string Title, Template Template, CoverPreset? CoverPreset, string? CoverImageKey, Guid? CustomTemplateId = null);
public sealed record RenameNotebookRequest(string Title);
public sealed record SaveContentRequest(
    IReadOnlyList<PageOrder>? Pages,
    IReadOnlyList<Guid>? DeletedPageIds,
    IReadOnlyList<ElementUpsert>? Upserts,
    IReadOnlyList<Guid>? DeletedElementIds);
public sealed record InviteByEmailRequest(IReadOnlyList<string> Emails, ShareRole Role, bool Notify = true, string? Message = null);
public sealed record UpdateSharePersonRequest(string Email, ShareRole? NewRole);
public sealed record SetLinkAccessRequest(LinkAccess Access);
public sealed record CoverUploadRequest(string ContentType, long Size);
public sealed record AssetUploadRequest(AssetKind Kind, string Name, string ContentType, long Size);
public sealed record UpdateTemplateSlotRequest(string? Label, bool Hidden, double OffsetX = 0, double OffsetY = 0);

[Authorize]
[ApiController]
[Route("api/notebooks")]
public sealed class NotebooksController : ControllerBase
{
    private readonly ISender _sender;

    public NotebooksController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>The caller's own notebooks, most recently updated first; <paramref name="search"/> filters by title.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<NotebookDto>>> GetNotebooks([FromQuery] string? search, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetNotebooksQuery(User.GetUserId(), search), cancellationToken));

    /// <summary>Notebooks someone else invited the caller to by email.</summary>
    [HttpGet("shared")]
    public async Task<ActionResult<IReadOnlyList<NotebookWithRoleDto>>> GetSharedNotebooks(CancellationToken cancellationToken)
    {
        var email = User.GetEmail();
        if (email is null) return Ok(Array.Empty<NotebookWithRoleDto>()); // a guest has no email to be shared with
        return Ok(await _sender.Send(new GetSharedNotebooksQuery(User.GetUserId(), email), cancellationToken));
    }

    /// <summary>The sample notebooks the app provides, in reading order. Anyone signed in can open them, but not change them.</summary>
    [HttpGet("samples")]
    public async Task<ActionResult<IReadOnlyList<NotebookWithRoleDto>>> GetSampleNotebooks(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetSampleNotebooksQuery(), cancellationToken));

    /// <summary>A notebook the caller can open, with their role on it. 404 whether it doesn't exist or they have no access.</summary>
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<NotebookWithRoleDto>> GetNotebook(Guid id, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new GetNotebookQuery(id, User.GetUserId(), User.GetEmail()), cancellationToken);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpPost]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<NotebookDto>> CreateNotebook([FromBody] CreateNotebookRequest request, CancellationToken cancellationToken)
    {
        var command = new CreateNotebookCommand(User.GetUserId(), request.Title, request.Template, request.CoverPreset, request.CoverImageKey, request.CustomTemplateId);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    [HttpPatch("{id:guid}")]
    public async Task<ActionResult<NotebookDto>> RenameNotebook(Guid id, [FromBody] RenameNotebookRequest request, CancellationToken cancellationToken)
    {
        var command = new RenameNotebookCommand(id, User.GetUserId(), request.Title);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteNotebook(Guid id, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new DeleteNotebookCommand(id, User.GetUserId()), cancellationToken);
        return ToActionResult(result);
    }

    /// <summary>
    /// What a signed-out visitor sees on the invite sign-in page: the notebook's title, emoji and its
    /// owner's name. Public on purpose (no access info), and the id is an unguessable GUID. 404 if it doesn't exist.
    /// </summary>
    [AllowAnonymous]
    [HttpGet("{id:guid}/invite-preview")]
    public async Task<ActionResult<NotebookInvitePreviewDto>> GetInvitePreview(Guid id, CancellationToken cancellationToken)
    {
        var preview = await _sender.Send(new GetNotebookInvitePreviewQuery(id), cancellationToken);
        return preview is null ? NotFound() : Ok(preview);
    }

    /// <summary>Step 1 of a custom cover: validates the file and returns where the browser should upload it (directly to storage).</summary>
    [HttpPost("cover-upload")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<UploadTicketDto>> RequestCoverUpload([FromBody] CoverUploadRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new RequestCoverUploadCommand(User.GetUserId(), request.ContentType, request.Size), cancellationToken));

    /// <summary>Validates an image or file about to be placed on a page and returns where the browser should upload it. Owner or editor only.</summary>
    [HttpPost("{id:guid}/assets/upload")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<UploadTicketDto>> RequestAssetUpload(Guid id, [FromBody] AssetUploadRequest request, CancellationToken cancellationToken)
    {
        var command = new RequestAssetUploadCommand(id, User.GetUserId(), User.GetEmail(), request.Kind, request.Name, request.ContentType, request.Size);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>
    /// A signed URL for reading a file uploaded into a notebook the caller can open. With <paramref name="info"/>,
    /// also its size and type. 404 if the key isn't such a file or the caller has no access.
    /// </summary>
    [HttpGet("assets")]
    public async Task<ActionResult<AssetDto>> GetAsset([FromQuery] string key, [FromQuery] string? download, [FromQuery] bool info, CancellationToken cancellationToken)
    {
        var asset = await _sender.Send(new GetAssetQuery(User.GetUserId(), User.GetEmail(), key, download, info), cancellationToken);
        return asset is null ? NotFound() : Ok(asset);
    }

    /// <summary>A notebook's pages and elements. 404 whether it doesn't exist or the caller has no access.</summary>
    [HttpGet("{id:guid}/content")]
    public async Task<ActionResult<NotebookContentDto>> GetContent(Guid id, CancellationToken cancellationToken)
    {
        var content = await _sender.Send(new GetNotebookContentQuery(id, User.GetUserId(), User.GetEmail()), cancellationToken);
        return content is null ? NotFound() : Ok(content);
    }

    [HttpPost("{id:guid}/content")]
    public async Task<IActionResult> SaveContent(Guid id, [FromBody] SaveContentRequest request, CancellationToken cancellationToken)
    {
        var command = new SaveNotebookContentCommand(
            id,
            User.GetUserId(),
            User.GetEmail(),
            request.Pages,
            request.DeletedPageIds ?? [],
            request.Upserts ?? [],
            request.DeletedElementIds ?? []);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>
    /// Starts a voice-note recording and returns the token every transcription request must carry.
    /// 503 when speech-to-text isn't configured; owner or editor only.
    /// </summary>
    [HttpPost("{id:guid}/voice/session")]
    [EnableRateLimiting(RateLimitPolicies.Ai)]
    public async Task<ActionResult<VoiceSessionDto>> StartVoiceSession(Guid id, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new StartVoiceSessionCommand(id, User.GetUserId(), User.GetEmail()), cancellationToken));

    /// <summary>
    /// Transcribes one spoken phrase. The body is the raw WAV file (16 kHz mono, a few seconds to ~20 s);
    /// <paramref name="lang"/> is an optional ISO 639-1 hint. Needs the token from the voice session endpoint.
    /// </summary>
    [HttpPost("{id:guid}/voice/transcribe")]
    [EnableRateLimiting(RateLimitPolicies.Transcribe)]
    [RequestSizeLimit(VoiceNoteErrors.MaxAudioBytes)]
    public async Task<ActionResult<TranscriptDto>> TranscribeVoiceNote(
        Guid id, [FromQuery] string? lang, [FromHeader(Name = "X-Voice-Token")] string? voiceToken, CancellationToken cancellationToken)
    {
        using var audio = new MemoryStream();
        await Request.Body.CopyToAsync(audio, cancellationToken);
        var command = new TranscribeVoiceNoteCommand(id, User.GetUserId(), User.GetEmail(), voiceToken, audio.ToArray(), lang);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>
    /// Records an edit to one printed area of a page's template: new text, removed from the page, or dragged to a new
    /// spot (offsets from where the template prints it). With none of those it goes back to the template's default.
    /// Owner or editor only.
    /// </summary>
    [HttpPut("{id:guid}/pages/{pageId:guid}/slots/{key}")]
    public async Task<ActionResult<PageDto>> UpdateTemplateSlot(Guid id, Guid pageId, string key, [FromBody] UpdateTemplateSlotRequest request, CancellationToken cancellationToken)
    {
        var command = new UpdateTemplateSlotCommand(id, pageId, User.GetUserId(), User.GetEmail(), key, request.Label, request.Hidden, request.OffsetX, request.OffsetY);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>Who has access and the link access setting. 404 unless the caller owns the notebook.</summary>
    [HttpGet("{id:guid}/share")]
    public async Task<ActionResult<ShareSettingsDto>> GetShareSettings(Guid id, CancellationToken cancellationToken)
    {
        var settings = await _sender.Send(new GetShareSettingsQuery(id, User.GetUserId()), cancellationToken);
        return settings is null ? NotFound() : Ok(settings);
    }

    /// <summary>Invites people by email (or updates their role, if already invited).</summary>
    [HttpPost("{id:guid}/share")]
    [EnableRateLimiting(RateLimitPolicies.Invite)]
    public async Task<ActionResult<int>> InviteByEmail(Guid id, [FromBody] InviteByEmailRequest request, CancellationToken cancellationToken)
    {
        var email = User.GetEmail();
        if (email is null) return Forbid(); // a guest has no email of their own, so can't be excluded from the invite list
        var command = new InviteByEmailCommand(id, User.GetUserId(), email, request.Emails, request.Role, request.Notify, request.Message);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    [HttpPatch("{id:guid}/share/people")]
    public async Task<IActionResult> UpdateSharePerson(Guid id, [FromBody] UpdateSharePersonRequest request, CancellationToken cancellationToken)
    {
        var command = new UpdateSharePersonCommand(id, User.GetUserId(), request.Email, request.NewRole);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    [HttpPatch("{id:guid}/link-access")]
    public async Task<IActionResult> SetLinkAccess(Guid id, [FromBody] SetLinkAccessRequest request, CancellationToken cancellationToken)
    {
        var command = new SetLinkAccessCommand(id, User.GetUserId(), request.Access);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>Maps a failed <see cref="Result"/> to the right HTTP status: 404 not found, 403 a permission check, 429/503 the speech service, else 400.</summary>
    private ActionResult ToActionResult(Result result) => result.IsSuccess ? Ok() : FailureResult(result.Error);

    private ActionResult<T> ToActionResult<T>(Result<T> result) => result.IsSuccess ? Ok(result.Value) : FailureResult(result.Error);

    private ActionResult FailureResult(string? error) => error switch
    {
        NotebookApplicationErrors.NotFound or NotebookApplicationErrors.PageNotFound => NotFound(error),
        NotebookApplicationErrors.OwnerOnly or NotebookApplicationErrors.NoEditAccess => Forbid(),
        VoiceNoteErrors.Busy => StatusCode(StatusCodes.Status429TooManyRequests, error),
        VoiceNoteErrors.NotConfigured or VoiceNoteErrors.Unavailable => StatusCode(StatusCodes.Status503ServiceUnavailable, error),
        VoiceNoteErrors.AudioTooLarge => StatusCode(StatusCodes.Status413PayloadTooLarge, error),
        VoiceNoteErrors.SessionInvalid or VoiceNoteErrors.SessionExpired => StatusCode(StatusCodes.Status401Unauthorized, error),
        BillingApplicationErrors.GoogleRequired => StatusCode(StatusCodes.Status403Forbidden, error),
        _ when BillingApplicationErrors.IsLimit(error) => StatusCode(StatusCodes.Status402PaymentRequired, error),
        _ => BadRequest(error),
    };
}

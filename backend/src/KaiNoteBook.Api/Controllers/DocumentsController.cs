using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Documents;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>A file already uploaded into a notebook, by its storage key.</summary>
public sealed record StoredDocumentRequest(string? Key, string? Name);

/// <summary>Reads the text of documents (PDF, Word, plain text) for the AI chat. Nothing is stored.</summary>
[Authorize]
[ApiController]
[Route("api/documents")]
[EnableRateLimiting(RateLimitPolicies.Documents)]
public sealed class DocumentsController : ControllerBase
{
    /// <summary>A little over <see cref="DocumentErrors.MaxUploadBytes"/>, for the form's own envelope.</summary>
    private const int MaxRequestBytes = DocumentErrors.MaxUploadBytes + 256 * 1024;

    private readonly ISender _sender;

    public DocumentsController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>The text of a document sent as form data (field <c>file</c>).</summary>
    [HttpPost("extract")]
    [RequestSizeLimit(MaxRequestBytes)]
    public async Task<ActionResult<DocumentDto>> Extract(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0) return BadRequest(DocumentErrors.NoFile);
        if (file.Length > DocumentErrors.MaxUploadBytes) return StatusCode(StatusCodes.Status413PayloadTooLarge, DocumentErrors.UploadTooLarge);

        await using var buffer = new MemoryStream((int)file.Length);
        await file.CopyToAsync(buffer, cancellationToken);
        return ToActionResult(await _sender.Send(new ExtractDocumentCommand(file.FileName, file.ContentType, buffer.ToArray()), cancellationToken));
    }

    /// <summary>The text of a file that is already in a notebook, which the caller must be able to open.</summary>
    [HttpPost("extract-stored")]
    public async Task<ActionResult<DocumentDto>> ExtractStored([FromBody] StoredDocumentRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Key) || string.IsNullOrWhiteSpace(request.Name)) return BadRequest(DocumentErrors.NoFile);

        var command = new ExtractStoredDocumentCommand(User.GetUserId(), User.GetEmail(), request.Key, request.Name);
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    private ActionResult<DocumentDto> ToActionResult(Result<DocumentDto> result) => result.IsSuccess ? Ok(result.Value) : result.Error switch
    {
        DocumentErrors.NoFile => BadRequest(result.Error),
        DocumentErrors.NotFound => NotFound(result.Error),
        DocumentErrors.UploadTooLarge or DocumentErrors.StoredTooLarge => StatusCode(StatusCodes.Status413PayloadTooLarge, result.Error),
        DocumentErrors.UnsupportedType => StatusCode(StatusCodes.Status415UnsupportedMediaType, result.Error),
        DocumentErrors.NoText or DocumentErrors.Unreadable => UnprocessableEntity(result.Error),
        _ => StatusCode(StatusCodes.Status503ServiceUnavailable, result.Error),
    };
}

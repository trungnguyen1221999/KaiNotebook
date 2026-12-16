using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Templates;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Templates;
using KaiNoteBook.Domain.Common;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

public sealed record SetPublishedRequest(bool Published);

/// <summary>
/// The admin site's editor for page templates. A template is plain data (a page colour and basic parts), validated by the backend, so it can
/// never carry HTML or a script. Only an admin may call it; every change is written to the audit log.
/// </summary>
[Authorize(Policy = AuthorizationPolicies.Admin)]
[ApiController]
[Route("api/admin/templates")]
public sealed class AdminTemplatesController : ControllerBase
{
    private readonly ISender _sender;

    public AdminTemplatesController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>Every template, drafts and retired ones too, with where each is used.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AdminTemplateDto>>> List(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new ListAdminTemplatesQuery(), cancellationToken));

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<AdminTemplateDto>> Get(Guid id, CancellationToken cancellationToken)
    {
        var template = await _sender.Send(new GetAdminTemplateQuery(id), cancellationToken);
        return template is null ? NotFound(TemplateApplicationErrors.NotFound) : Ok(template);
    }

    /// <summary>Makes a template. It starts as a draft that nobody can choose until it is published.</summary>
    [HttpPost]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<AdminTemplateDto>> Create([FromBody] TemplateInput input, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new CreateTemplateCommand(User.GetUserId(), input, User.IsDemo()), cancellationToken));

    /// <summary>Changes a template. Every page that uses it looks different at once.</summary>
    [HttpPut("{id:guid}")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<AdminTemplateDto>> Update(Guid id, [FromBody] TemplateInput input, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new UpdateTemplateCommand(User.GetUserId(), id, input, User.IsDemo()), cancellationToken));

    /// <summary>Offers the template to everyone, or stops offering it. Pages that already use it keep working.</summary>
    [HttpPost("{id:guid}/publish")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<AdminTemplateDto>> SetPublished(Guid id, [FromBody] SetPublishedRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new SetTemplatePublishedCommand(User.GetUserId(), id, request.Published, User.IsDemo()), cancellationToken));

    /// <summary>Deletes a template nobody uses; one in use is refused (unpublish it instead).</summary>
    [HttpDelete("{id:guid}")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new DeleteTemplateCommand(User.GetUserId(), id, User.IsDemo()), cancellationToken);
        if (result.IsSuccess) return NoContent();
        return result.Error == TemplateApplicationErrors.NotFound ? NotFound(result.Error) : BadRequest(result.Error);
    }

    private ActionResult<T> ToActionResult<T>(Result<T> result)
    {
        if (result.IsSuccess) return Ok(result.Value);
        return result.Error == TemplateApplicationErrors.NotFound ? NotFound(result.Error) : BadRequest(result.Error);
    }
}

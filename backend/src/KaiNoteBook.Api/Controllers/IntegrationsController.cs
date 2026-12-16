using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Integrations;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Domain.Common;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>
/// The admin site's editor for outside services' keys and models. Only an admin may call it. A secret is accepted here but never returned
/// whole: reads show only its last four characters. Changes are written to the audit log (who and which setting, never the value).
/// </summary>
[Authorize(Policy = AuthorizationPolicies.Admin)]
[ApiController]
[Route("api/admin/integrations")]
public sealed class IntegrationsController : ControllerBase
{
    private readonly ISender _sender;

    public IntegrationsController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>The body of <see cref="Update"/>: configuration key to new value. A value sets it, <c>""</c> removes the admin's value, null or a key left out leaves it alone.</summary>
    public sealed record UpdateRequest(Dictionary<string, string?>? Values);

    /// <summary>Every service with its settings (secrets masked) and the latest changes.</summary>
    [HttpGet]
    public async Task<ActionResult<IntegrationsDto>> List(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetIntegrationsQuery(), cancellationToken));

    /// <summary>Changes the settings of one service. Takes effect at once, with no restart.</summary>
    [HttpPut("{serviceId}")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<IntegrationDto>> Update(string serviceId, [FromBody] UpdateRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new UpdateIntegrationCommand(User.GetUserId(), serviceId, request.Values ?? []), cancellationToken));

    /// <summary>Asks the provider whether it accepts the service's current settings. Some providers count it as one use.</summary>
    [HttpPost("{serviceId}/test")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<IntegrationTestDto>> Test(string serviceId, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new TestIntegrationCommand(serviceId), cancellationToken));

    private ActionResult<T> ToActionResult<T>(Result<T> result)
    {
        if (result.IsSuccess) return Ok(result.Value);
        return result.Error == IntegrationErrors.UnknownService ? NotFound(result.Error) : BadRequest(result.Error);
    }
}

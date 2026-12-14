using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Users;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace KaiNoteBook.Api.Controllers;

public sealed record UpdateNotificationsRequest(bool? NotifyOnShare, bool? NotifyOnTaskRun);

/// <summary>The signed-in user's own account: what Settings shows, their email preferences, and deleting the account.</summary>
[Authorize]
[ApiController]
[Route("api/users/me")]
public sealed class UsersController : ControllerBase
{
    private readonly ISender _sender;

    public UsersController(ISender sender)
    {
        _sender = sender;
    }

    [HttpGet]
    public async Task<ActionResult<MeDto>> GetMe(CancellationToken cancellationToken)
    {
        var me = await _sender.Send(new GetMeQuery(User.GetUserId()), cancellationToken);
        return me is null ? NotFound(UserApplicationErrors.NotFound) : Ok(me);
    }

    /// <summary>The caller's plan, what it allows, and how much of it they have used.</summary>
    [HttpGet("entitlements")]
    public async Task<ActionResult<EntitlementsDto>> GetEntitlements(CancellationToken cancellationToken)
    {
        var entitlements = await _sender.Send(new GetEntitlementsQuery(User.GetUserId()), cancellationToken);
        return entitlements is null ? NotFound(UserApplicationErrors.NotFound) : Ok(entitlements);
    }

    /// <summary>Turns email notifications on or off; a switch left out of the body is not changed.</summary>
    [HttpPatch("notifications")]
    public async Task<ActionResult<MeDto>> UpdateNotifications([FromBody] UpdateNotificationsRequest request, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new UpdateNotificationPreferencesCommand(User.GetUserId(), request.NotifyOnShare, request.NotifyOnTaskRun), cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : NotFound(result.Error);
    }

    /// <summary>Permanently deletes the account and everything in it. Cannot be undone.</summary>
    [HttpDelete]
    public async Task<IActionResult> DeleteAccount(CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new DeleteAccountCommand(User.GetUserId()), cancellationToken);
        if (result.IsSuccess) return NoContent();
        // The subscription couldn't be ended at the payment provider, so the account was kept.
        return result.Error == PaymentErrors.CouldNotCancel ? StatusCode(StatusCodes.Status503ServiceUnavailable, result.Error) : NotFound(result.Error);
    }
}

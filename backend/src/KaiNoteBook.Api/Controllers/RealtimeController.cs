using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Queries.Realtime;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>Opening a realtime connection (see <c>Realtime/</c>).</summary>
[Authorize]
[ApiController]
[Route("api/realtime")]
public sealed class RealtimeController : ControllerBase
{
    private readonly ISender _sender;

    public RealtimeController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>
    /// A ticket that lets the browser open a realtime connection as the signed-in user. It lasts two minutes and works for nothing else;
    /// a reconnect asks for a new one. What the connection may do is decided by the hub (the Live View needs an admin).
    /// </summary>
    [HttpPost("ticket")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<RealtimeTicketDto>> Ticket(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new IssueRealtimeTicketQuery(User.GetUserId()), cancellationToken));
}

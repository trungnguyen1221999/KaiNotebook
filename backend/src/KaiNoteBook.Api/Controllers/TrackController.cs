using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Visitors;
using KaiNoteBook.Infrastructure;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>
/// Where the site's tracker reports a page view or a heartbeat. Anonymous, since a visitor may not be signed in, and anonymous by
/// design: the caller's address and browser become a daily-rotating hash and a place, and are not stored.
/// </summary>
[ApiController]
[Route("api/track")]
[AllowAnonymous]
public sealed class TrackController : ControllerBase
{
    private readonly ISender _sender;
    private readonly IConfiguration _configuration;

    public TrackController(ISender sender, IConfiguration configuration)
    {
        _sender = sender;
        _configuration = configuration;
    }

    /// <summary><c>path</c> is the page; <c>referrer</c> is where the visitor came from (the first page of a visit); <c>heartbeat</c> only says the visitor is still there.</summary>
    public sealed record TrackRequest(string? Path, string? Referrer, bool Heartbeat);

    /// <summary>Always answers 204, whether or not the visit was counted (a robot, the admin area...), so nothing can be probed through it.</summary>
    [HttpPost]
    [EnableRateLimiting(RateLimitPolicies.Track)]
    public async Task<IActionResult> Track([FromBody] TrackRequest request, CancellationToken cancellationToken)
    {
        var ownHost = Uri.TryCreate(_configuration[AppSettings.Frontend.Origin], UriKind.Absolute, out var origin) ? origin.Host : null;
        await _sender.Send(new TrackVisitCommand(
            request.Path, request.Referrer, request.Heartbeat,
            HttpContext.Connection.RemoteIpAddress?.ToString(), Request.Headers.UserAgent.ToString(), ownHost), cancellationToken);
        return NoContent();
    }
}

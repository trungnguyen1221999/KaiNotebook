using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Admin;
using KaiNoteBook.Application.Commands.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

public sealed record GrantProRequest(int Days);
public sealed record ChangeRoleRequest(Role Role);

/// <summary>
/// The admin dashboard's data: platform-wide counts, users, subscriptions and settings. Only an admin may call any of it
/// (checked against the database on every request), and none of it contains anyone's notebook content.
/// </summary>
[Authorize(Policy = AuthorizationPolicies.Admin)]
[ApiController]
[Route("api/admin")]
public sealed class AdminController : ControllerBase
{
    private readonly ISender _sender;

    public AdminController(ISender sender)
    {
        _sender = sender;
    }

    /// <summary>
    /// Platform-wide numbers. <c>from</c> and <c>to</c> are days (<c>yyyy-MM-dd</c>, UTC, both included); leave them out for the last 30 days.
    /// <c>compare</c> is <c>previous</c> (default: the same number of days right before), <c>year</c> (the same dates a year earlier) or <c>none</c>.
    /// </summary>
    [HttpGet("overview")]
    public async Task<ActionResult<AdminOverviewDto>> Overview(DateOnly? from, DateOnly? to, string? compare, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetAdminOverviewQuery(from, to, compare), cancellationToken));

    /// <summary>One page of users. <c>plan</c> is "free" or "pro"; <c>sort</c> is "newest", "oldest" or "email". A page is at most 100 users.</summary>
    [HttpGet("users")]
    public async Task<ActionResult<PagedDto<AdminUserRowDto>>> Users(
        string? search, AccountType? accountType, Role? role, string? plan, string? sort, int page = 1, int pageSize = ListAdminUsersQuery.DefaultPageSize, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new ListAdminUsersQuery(search, accountType, role, plan, sort, page, pageSize, SearchEmails: !base.User.IsDemo()), cancellationToken));

    [HttpGet("users/{id:guid}")]
    public async Task<ActionResult<AdminUserDto>> User(Guid id, CancellationToken cancellationToken)
    {
        var user = await _sender.Send(new GetAdminUserQuery(id), cancellationToken);
        return user is null ? NotFound("User not found.") : Ok(user);
    }

    /// <summary>Gives a user the Pro plan for the given number of days, without paying.</summary>
    [HttpPost("users/{id:guid}/pro")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<IActionResult> GrantPro(Guid id, [FromBody] GrantProRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new GrantProCommand(base.User.GetUserId(), id, request.Days), cancellationToken));

    /// <summary>Takes back a Pro plan an admin gave. One the user pays for is not affected.</summary>
    [HttpDelete("users/{id:guid}/pro")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<IActionResult> RevokePro(Guid id, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new RevokeProCommand(base.User.GetUserId(), id), cancellationToken));

    /// <summary>Makes a user an admin ("Admin") or takes the role away ("Member"). Not your own, and not one that comes from <c>Admin:Emails</c>.</summary>
    [HttpPut("users/{id:guid}/role")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<IActionResult> ChangeRole(Guid id, [FromBody] ChangeRoleRequest request, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new ChangeRoleCommand(base.User.GetUserId(), id, request.Role), cancellationToken));

    /// <summary>Permanently deletes a user's account and everything they own. Not your own, and not an admin's.</summary>
    [HttpDelete("users/{id:guid}")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<IActionResult> DeleteUser(Guid id, CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new DeleteUserCommand(base.User.GetUserId(), id), cancellationToken));

    /// <summary>The latest admin actions, newest first (<c>take</c> up to 500, default 100).</summary>
    [HttpGet("audit")]
    public async Task<ActionResult<IReadOnlyList<AuditEntryDto>>> Audit(int take = GetAdminAuditQuery.DefaultTake, CancellationToken cancellationToken = default) =>
        Ok(await _sender.Send(new GetAdminAuditQuery(take), cancellationToken));

    private IActionResult ToActionResult(Result result)
    {
        if (result.IsSuccess) return NoContent();
        return result.Error == UserApplicationErrors.NotFound ? NotFound(result.Error) : BadRequest(result.Error);
    }

    /// <summary>
    /// What was really collected (from the payment ledger) over a range of days, and what the running subscriptions bring in per month. Same
    /// <c>from</c>, <c>to</c> and <c>compare</c> as the overview.
    /// </summary>
    [HttpGet("revenue")]
    public async Task<ActionResult<AdminRevenueDto>> Revenue(DateOnly? from, DateOnly? to, string? compare, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetAdminRevenueQuery(from, to, compare), cancellationToken));

    /// <summary>
    /// Catches the app up with Stripe: reads each customer's subscription, invoices and refunds and fills in the price and the payment ledger where
    /// they are missing. Safe to run again. Looks at up to 200 subscriptions, most recently changed first.
    /// </summary>
    [HttpPost("revenue/sync")]
    [Authorize(Policy = AuthorizationPolicies.FullAdmin)]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<PaymentSyncDto>> SyncPayments(CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new SyncPaymentsCommand(base.User.GetUserId()), cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : StatusCode(StatusCodes.Status503ServiceUnavailable, result.Error);
    }

    /// <summary>Who is on the site right now, the last 30 minutes of page views, what visitors are doing and where they are.</summary>
    [HttpGet("live")]
    public async Task<ActionResult<LiveViewDto>> Live(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetLiveViewQuery(), cancellationToken));

    /// <summary>Visits and page views over a range of days (same <c>from</c>, <c>to</c> and <c>compare</c> as the overview), the top pages, referrers and places, and the sign-up funnel.</summary>
    [HttpGet("traffic")]
    public async Task<ActionResult<TrafficDto>> Traffic(DateOnly? from, DateOnly? to, string? compare, CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetTrafficQuery(from, to, compare), cancellationToken));

    [HttpGet("settings")]
    public async Task<ActionResult<AdminSettingsDto>> Settings(CancellationToken cancellationToken) =>
        Ok(await _sender.Send(new GetAdminSettingsQuery(), cancellationToken));
}

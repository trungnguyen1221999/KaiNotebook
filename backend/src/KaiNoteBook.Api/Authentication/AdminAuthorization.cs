using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;

namespace KaiNoteBook.Api.Authentication;

/// <summary>The names of the authorization policies, used with <c>[Authorize(Policy = ...)]</c>.</summary>
public static class AuthorizationPolicies
{
    /// <summary>The caller is an admin right now, as the database says. The admin demo's account counts: it may look at everything and make its own things.</summary>
    public const string Admin = "Admin";

    /// <summary>The caller is a real admin. For what the admin demo may not do: act on other people's accounts, change keys, offer templates.</summary>
    public const string FullAdmin = "FullAdmin";
}

/// <summary>Requires the caller to be an admin.</summary>
public sealed class AdminRequirement : IAuthorizationRequirement
{
}

/// <summary>
/// Decides <see cref="AdminRequirement"/> from the database, not from the token's role claim: a token lives for days, so
/// a claim would keep working after someone was taken off the admin list. One small read per admin request.
/// </summary>
public sealed class AdminAuthorizationHandler : AuthorizationHandler<AdminRequirement>
{
    private readonly IRepository<User> _users;

    public AdminAuthorizationHandler(IRepository<User> users)
    {
        _users = users;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, AdminRequirement requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true) return;
        if (!Guid.TryParse(context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var userId)) return;

        var user = await _users.FindByIdAsync(userId);
        if (user is { Role: Role.Admin or Role.DemoAdmin }) context.Succeed(requirement);
    }
}

/// <summary>Requires the caller to be a real admin, not the admin demo's account.</summary>
public sealed class FullAdminRequirement : IAuthorizationRequirement
{
}

/// <summary>Succeeds for a real admin; for the demo's account it fails with a message the caller is shown (see <see cref="DemoAuthorizationResultHandler"/>).</summary>
public sealed class FullAdminAuthorizationHandler : AuthorizationHandler<FullAdminRequirement>
{
    private readonly IRepository<User> _users;

    public FullAdminAuthorizationHandler(IRepository<User> users)
    {
        _users = users;
    }

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, FullAdminRequirement requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true) return;
        if (!Guid.TryParse(context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var userId)) return;

        var user = await _users.FindByIdAsync(userId);
        if (user is { Role: Role.Admin }) context.Succeed(requirement);
        else if (user is { Role: Role.DemoAdmin }) context.Fail(new AuthorizationFailureReason(this, DemoErrors.NotAllowed));
    }
}

/// <summary>Answers a refusal that has a message (the demo's) with <c>403</c> and that message as JSON, like the rest of the API; any other refusal is left to the default.</summary>
public sealed class DemoAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _default = new();

    public async Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult authorizeResult)
    {
        var message = authorizeResult.Forbidden ? authorizeResult.AuthorizationFailure?.FailureReasons.Select(r => r.Message).FirstOrDefault(m => !string.IsNullOrEmpty(m)) : null;
        if (message is null)
        {
            await _default.HandleAsync(next, context, policy, authorizeResult);
            return;
        }

        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(message);
    }
}

using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using Microsoft.AspNetCore.Authorization;

namespace KaiNoteBook.Api.Authentication;

/// <summary>The names of the authorization policies, used with <c>[Authorize(Policy = ...)]</c>.</summary>
public static class AuthorizationPolicies
{
    /// <summary>The caller is an admin right now, as the database says.</summary>
    public const string Admin = "Admin";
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
        if (user is { Role: Role.Admin }) context.Succeed(requirement);
    }
}

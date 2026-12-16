using System.Security.Claims;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Api.Authentication;

/// <summary>Reads the signed-in user's id/email out of the JWT claims ASP.NET Core attaches to every authorized request.</summary>
public static class CurrentUserExtensions
{
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        Guid.Parse(user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? throw new InvalidOperationException("The request has no user id claim."));

    /// <summary>Whether this is the admin demo's throwaway account (its token carries that role).</summary>
    public static bool IsDemo(this ClaimsPrincipal user) => user.IsInRole(nameof(Role.DemoAdmin));

    /// <summary>Null for a guest — they have no email.</summary>
    public static string? GetEmail(this ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.Email);
}

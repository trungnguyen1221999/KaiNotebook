using System.Security.Claims;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Infrastructure;
using KaiNoteBook.Infrastructure.Identity;
using MediatR;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>What the sign-in pages may offer on this server.</summary>
public sealed record AuthOptionsDto(bool AdminDemo, int AdminDemoHours);

[ApiController]
[Route("api/auth")]
public sealed class AuthController : ControllerBase
{
    private readonly ISender _sender;
    private readonly FrontendOrigins _frontend;
    private readonly DemoOptions _demo;

    public AuthController(ISender sender, FrontendOrigins frontend, DemoOptions demo)
    {
        _sender = sender;
        _frontend = frontend;
        _demo = demo;
    }

    /// <summary>Whether the admin demo button is on and how long a demo lasts, so the admin pages can say so.</summary>
    [HttpGet("options")]
    [AllowAnonymous]
    public ActionResult<AuthOptionsDto> Options() => Ok(new AuthOptionsDto(_demo.AdminEnabled, _demo.SessionHours));

    /// <summary>
    /// Starts an admin demo: signs in a throwaway account that can look around the admin site (emails and keys hidden) and make its own
    /// things, and is deleted after <c>Demo:SessionHours</c>. <c>404</c> when the demo is off, <c>429</c> past a few a day from one network.
    /// </summary>
    [HttpPost("demo")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.SignIn)]
    public async Task<ActionResult<AuthResult>> SignInAsDemoAdmin(CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new SignInAsDemoAdminCommand(RateLimitingExtensions.ClientKey(HttpContext)), cancellationToken);
        if (result.IsSuccess) return Ok(result.Value);
        return result.Error == DemoErrors.Disabled ? NotFound(result.Error) : StatusCode(StatusCodes.Status429TooManyRequests, result.Error);
    }

    /// <summary>
    /// Starts the Google sign-in handshake: redirects the browser to Google's
    /// consent screen. <paramref name="guestToken"/> (if the caller is
    /// currently a guest) and <paramref name="next"/> (where to return to in
    /// the frontend afterwards) both survive the round trip via
    /// <see cref="AuthenticationProperties.Items"/>, so <see cref="GoogleCallback"/>
    /// can upgrade that same guest instead of creating a brand new account.
    /// </summary>
    [HttpGet("google/login")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.SignIn)]
    public IActionResult GoogleLogin(string? guestToken, string? next, string? origin)
    {
        var properties = new AuthenticationProperties
        {
            RedirectUri = Url.Action(nameof(GoogleCallback)),
        };
        if (guestToken is not null) properties.Items["guestToken"] = guestToken;
        if (next is not null) properties.Items["next"] = next;
        // The site the sign-in started from, so it returns there; only an allowed origin is kept, anything else falls back to the main one.
        if (_frontend.Match(origin) is { } startedFrom) properties.Items["origin"] = startedFrom;

        return Challenge(properties, GoogleDefaults.AuthenticationScheme);
    }

    /// <summary>
    /// Where Google redirects back to once the user consents. Reads the
    /// claims Google handed back, signs in/up/upgrades through Application,
    /// then redirects the browser to the frontend with the issued JWT.
    /// </summary>
    [HttpGet("google/callback")]
    [AllowAnonymous]
    public async Task<IActionResult> GoogleCallback(CancellationToken cancellationToken)
    {
        var authenticateResult = await HttpContext.AuthenticateAsync(GoogleAndJwtAuthenticationExtensions.ExternalScheme);
        if (!authenticateResult.Succeeded || authenticateResult.Principal is null)
            return Unauthorized();

        var principal = authenticateResult.Principal;
        var googleId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        var email = principal.FindFirstValue(ClaimTypes.Email);
        var name = principal.FindFirstValue(ClaimTypes.Name);
        var avatarUrl = principal.FindFirstValue("picture");

        if (googleId is null || email is null)
            return BadRequest("Google did not return the expected claims.");

        string? guestToken = null;
        authenticateResult.Properties?.Items.TryGetValue("guestToken", out guestToken);
        string? next = null;
        authenticateResult.Properties?.Items.TryGetValue("next", out next);
        string? origin = null;
        authenticateResult.Properties?.Items.TryGetValue("origin", out origin);

        var command = new SignInWithGoogleCommand(googleId, email, name, avatarUrl, guestToken);
        var result = await _sender.Send(command, cancellationToken);

        // The external cookie has done its job — the JWT is the app's real session from here on.
        await HttpContext.SignOutAsync(GoogleAndJwtAuthenticationExtensions.ExternalScheme);

        var frontendCallbackUrl = _frontend.CallbackUrl(_frontend.Match(origin) ?? _frontend.Primary);
        var redirectUrl = $"{frontendCallbackUrl}?token={Uri.EscapeDataString(result.Token)}";
        if (next is not null) redirectUrl += $"&next={Uri.EscapeDataString(next)}";
        return Redirect(redirectUrl);
    }

    /// <summary>
    /// Signs in as a guest — reclaims <paramref name="guestToken"/>'s account
    /// if it's still valid, otherwise creates a brand new guest account. A client may only create a few new guests an
    /// hour; past that this answers 429.
    /// </summary>
    [HttpPost("guest")]
    [AllowAnonymous]
    [EnableRateLimiting(RateLimitPolicies.SignIn)]
    public async Task<ActionResult<AuthResult>> SignInAsGuest([FromBody] string? guestToken, CancellationToken cancellationToken)
    {
        var result = await _sender.Send(new SignInAsGuestCommand(guestToken, RateLimitingExtensions.ClientKey(HttpContext)), cancellationToken);
        return result.IsSuccess ? Ok(result.Value) : StatusCode(StatusCodes.Status429TooManyRequests, result.Error);
    }
}

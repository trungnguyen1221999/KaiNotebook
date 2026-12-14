using System.Text;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Api.RateLimiting;
using KaiNoteBook.Application.Commands.Billing;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Infrastructure;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace KaiNoteBook.Api.Controllers;

/// <summary>The checkout a user has just come back from, by the id the payment page put in the address.</summary>
public sealed record ConfirmCheckoutRequest(string? CheckoutId);

/// <summary>Paying for the paid plan: sending the user to the payment provider, and hearing back from it.</summary>
[ApiController]
[Route("api/billing")]
public sealed class BillingController : ControllerBase
{
    private const int MaxWebhookBytes = 1024 * 1024;

    private readonly ISender _sender;
    private readonly string _frontendOrigin;

    public BillingController(ISender sender, IConfiguration configuration)
    {
        _sender = sender;
        _frontendOrigin = (configuration[AppSettings.Frontend.Origin] ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Frontend.Origin}")).TrimEnd('/');
    }

    /// <summary>Starts paying for the paid plan. Returns the payment page's address; the browser goes there and comes back to the billing settings.</summary>
    [Authorize]
    [HttpPost("checkout")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<RedirectDto>> Checkout(CancellationToken cancellationToken)
    {
        var command = new StartCheckoutCommand(
            User.GetUserId(),
            // Stripe replaces the placeholder with the checkout's id.
            $"{_frontendOrigin}/dashboard/settings/billing?checkout=success&checkout_id={{CHECKOUT_SESSION_ID}}",
            $"{_frontendOrigin}/dashboard/pricing?checkout=cancelled");
        return ToActionResult(await _sender.Send(command, cancellationToken));
    }

    /// <summary>The address of the page where the user manages their subscription: card, invoices, cancelling.</summary>
    [Authorize]
    [HttpPost("portal")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult<RedirectDto>> Portal(CancellationToken cancellationToken) =>
        ToActionResult(await _sender.Send(new OpenBillingPortalCommand(User.GetUserId(), $"{_frontendOrigin}/dashboard/settings/billing"), cancellationToken));

    /// <summary>Called when the user is back from paying, so the plan is right straight away instead of when the provider's notification arrives.</summary>
    [Authorize]
    [HttpPost("confirm")]
    [EnableRateLimiting(RateLimitPolicies.Create)]
    public async Task<ActionResult> Confirm([FromBody] ConfirmCheckoutRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.CheckoutId) || request.CheckoutId.Length > 200) return BadRequest(PaymentErrors.CheckoutNotFound);
        return ToActionResult(await _sender.Send(new ConfirmCheckoutCommand(User.GetUserId(), request.CheckoutId), cancellationToken));
    }

    /// <summary>
    /// Where the payment provider reports what happens to subscriptions (renewals, cancellations, failed payments). It has no
    /// sign-in: the signature in the <c>Stripe-Signature</c> header, made with the webhook secret, is what is trusted.
    /// </summary>
    [AllowAnonymous]
    [HttpPost("webhook")]
    [RequestSizeLimit(MaxWebhookBytes)]
    public async Task<ActionResult> Webhook(CancellationToken cancellationToken)
    {
        using var reader = new StreamReader(Request.Body, Encoding.UTF8);
        var payload = await reader.ReadToEndAsync(cancellationToken);
        var signature = Request.Headers["Stripe-Signature"].ToString();
        if (signature.Length == 0) return BadRequest(PaymentErrors.InvalidWebhook);

        return ToActionResult(await _sender.Send(new HandlePaymentWebhookCommand(payload, signature), cancellationToken));
    }

    private ActionResult<T> ToActionResult<T>(Result<T> result) => result.IsSuccess ? Ok(result.Value) : FailureResult(result.Error);

    private ActionResult ToActionResult(Result result) => result.IsSuccess ? Ok() : FailureResult(result.Error);

    /// <summary>Maps a payment failure to a status: 403 a guest, 404 nothing to manage, 409 already Pro, 400 a checkout that isn't valid, 503 not set up or the provider is down.</summary>
    private ActionResult FailureResult(string? error) => error switch
    {
        BillingApplicationErrors.GoogleRequired => StatusCode(StatusCodes.Status403Forbidden, error),
        PaymentErrors.AlreadyPro => StatusCode(StatusCodes.Status409Conflict, error),
        PaymentErrors.NoSubscription or PaymentErrors.CheckoutNotFound => StatusCode(StatusCodes.Status404NotFound, error),
        PaymentErrors.CheckoutNotPaid or PaymentErrors.InvalidWebhook => BadRequest(error),
        PaymentErrors.NotConfigured or PaymentErrors.Unavailable => StatusCode(StatusCodes.Status503ServiceUnavailable, error),
        UserApplicationErrors.NotFound => StatusCode(StatusCodes.Status404NotFound, error),
        _ => BadRequest(error),
    };
}

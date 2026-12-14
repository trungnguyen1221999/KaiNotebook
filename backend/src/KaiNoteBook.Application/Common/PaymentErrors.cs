namespace KaiNoteBook.Application.Common;

/// <summary>Messages for paying for the paid plan, safe to show the user.</summary>
public static class PaymentErrors
{
    public const string NotConfigured = "Payments are not set up yet.";
    public const string AlreadyPro = "You already have the Pro plan.";
    public const string NoSubscription = "You don't have a subscription to manage yet.";
    public const string CheckoutNotFound = "We couldn't find that checkout.";
    public const string CheckoutNotPaid = "That checkout hasn't been completed.";
    public const string InvalidWebhook = "The payment notification couldn't be verified.";
    public const string Unavailable = "The payment service is unavailable right now. Please try again.";
    public const string CouldNotCancel = "We couldn't cancel your subscription, so your account wasn't deleted. Please try again.";
}

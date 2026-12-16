using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Demo;

/// <summary>What the admin demo hides: people's emails and every key. Done where the backend builds the answer, so the browser never receives them.</summary>
public static class DemoPrivacy
{
    /// <summary><c>kai@gmail.com</c> becomes <c>k***@gmail.com</c>: enough to tell accounts apart, not to contact anyone.</summary>
    public static string? Email(string? email)
    {
        if (string.IsNullOrEmpty(email)) return email;
        var at = email.IndexOf('@');
        return at <= 0 ? "***" : $"{email[0]}***{email[at..]}";
    }

    public static AdminUserRowDto Hide(this AdminUserRowDto row) => row with { Email = Email(row.Email) };

    public static AdminSubscriptionDto Hide(this AdminSubscriptionDto subscription) => subscription with { Email = Email(subscription.Email) };

    public static AdminPaymentDto Hide(this AdminPaymentDto payment) => payment with { Email = Email(payment.Email) };

    public static AuditEntryDto Hide(this AuditEntryDto entry) => entry with { Actor = Email(entry.Actor) };

    public static AdminUserDto Hide(this AdminUserDto user) =>
        user with { Email = Email(user.Email), Subscription = user.Subscription?.Hide() };

    /// <summary>A secret shows only dots, and a value that is an address shows as one above.</summary>
    public static IntegrationDto Hide(this IntegrationDto service) =>
        service with
        {
            Fields = [.. service.Fields.Select(f => f with { Value = f.Secret ? (f.Value is null ? null : "••••") : f.Value is { } v && v.Contains('@') ? Email(v) : f.Value })],
        };
}

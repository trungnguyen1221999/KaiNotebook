using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Integrations;

namespace KaiNoteBook.Application.Commands.Integrations;

/// <summary>The messages the integration commands answer with. <see cref="UnknownService"/> is the one that means "not found".</summary>
public static class IntegrationErrors
{
    public const string UnknownService = "Unknown service.";
    public const string UnknownSetting = "That setting can't be changed here.";
    public const string NoMasterKey = "Keys can't be saved until the backend has a master key (Integrations:MasterKey).";
    public const string TooLong = "That value is too long.";
    public const string InvalidCharacters = "That value has characters it can't have (spaces or line breaks).";
    public const string InvalidModel = "A model name has only letters, digits and . _ : / -";
    public const string InvalidEmail = "That is not an email address.";
    public static string WrongPrefix(string label, string prefix) => $"{label} should start with \"{prefix}\".";
}

/// <summary>Builds what the admin sees of a service from the current settings, and checks what the admin sends back.</summary>
public static class IntegrationRules
{
    public const int MaxValueLength = 400;

    public static IntegrationDto Describe(IntegrationService service, IServiceSettings settings)
    {
        var fields = service.Fields.Select(f =>
        {
            var value = settings.Get(f.Key);
            return new IntegrationFieldDto(f.Key, f.Label, f.Secret, f.Required, settings.SourceOf(f.Key), f.Secret ? Mask(value) : value, f.Prefix);
        }).ToList();

        var configured = service.Fields.Where(f => f.Required).All(f => settings.Get(f.Key) is not null);
        return new IntegrationDto(service.Id, service.Name, service.Description, configured, fields);
    }

    /// <summary>The last four characters behind dots, so an admin can tell which key is set; short values show nothing but dots.</summary>
    public static string? Mask(string? secret) => secret is null ? null : secret.Length >= 12 ? "••••" + secret[^4..] : "••••";

    /// <summary>The reason <paramref name="value"/> (already trimmed and not empty) is not acceptable for <paramref name="field"/>, or null.</summary>
    public static string? Validate(IntegrationField field, string value)
    {
        if (value.Length > MaxValueLength) return IntegrationErrors.TooLong;
        if (value.Any(char.IsControl)) return IntegrationErrors.InvalidCharacters;

        // Keys, ids, models and addresses never contain a space; only a sender's display name may.
        if (field.Key != "SendGrid:FromName" && value.Any(char.IsWhiteSpace)) return IntegrationErrors.InvalidCharacters;
        if (field.Key.EndsWith(":Model", StringComparison.Ordinal) && !value.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or ':' or '/' or '-')) return IntegrationErrors.InvalidModel;
        if (field.Key == "SendGrid:FromEmail" && (!value.Contains('@') || value.StartsWith('@') || value.EndsWith('@'))) return IntegrationErrors.InvalidEmail;
        if (field.Prefix is not null && !value.StartsWith(field.Prefix, StringComparison.Ordinal)) return IntegrationErrors.WrongPrefix(field.Label, field.Prefix);
        return null;
    }
}

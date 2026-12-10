using System.Text.RegularExpressions;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Errors;

namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// A validated, normalized email address — trimmed and lower-cased, so two
/// addresses that only differ by case or whitespace compare equal. Used
/// instead of a raw string wherever an email enters the domain (e.g. a
/// notebook share's invitee), so an invalid address can never be stored.
/// </summary>
public sealed partial record Email
{
    public string Value { get; }

    // Private: every Email must go through Create, so an invalid one can never exist.
    private Email(string value) => Value = value;

    public static Email Create(string value)
    {
        var normalized = (value ?? string.Empty).Trim().ToLowerInvariant();
        if (!Pattern().IsMatch(normalized)) throw new DomainException(NotebookErrors.EmailInvalid(value ?? string.Empty));
        return new Email(normalized);
    }

    public override string ToString() => Value;

    [GeneratedRegex(@"^[^@\s]+@[^@\s]+\.[^@\s]+$")]
    private static partial Regex Pattern();
}

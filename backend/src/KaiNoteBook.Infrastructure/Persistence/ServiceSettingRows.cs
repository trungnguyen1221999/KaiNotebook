namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// A setting an admin changed from the admin site. It takes precedence over the same key in the configuration. A secret's
/// <see cref="Value"/> is encrypted (see <c>AesGcmSecretProtector</c>); anything else is stored as it is.
/// </summary>
public sealed class ServiceSettingRow
{
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
    public bool IsSecret { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}

/// <summary>One thing an admin did: who, what, to what. Never the values involved. Not tied to the user by a foreign key, so the history outlives the account.</summary>
public sealed class AuditLogRow
{
    public Guid Id { get; set; }
    public Guid ActorId { get; set; }
    public string Action { get; set; } = "";
    public string Target { get; set; } = "";
    public string? Detail { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
}

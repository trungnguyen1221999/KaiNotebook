using KaiNoteBook.Application.Common.Models;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>Where a setting's current value comes from.</summary>
public enum SettingSource
{
    /// <summary>Nothing is set.</summary>
    Unset,

    /// <summary>The configuration files, user secrets or environment variables.</summary>
    Configuration,

    /// <summary>Changed in the admin site; takes precedence over the configuration.</summary>
    Database,
}

/// <summary>A change to one setting. A null or empty <paramref name="Value"/> removes the admin's value, so the configuration applies again.</summary>
public sealed record SettingChange(string Key, string? Value, bool Secret);

/// <summary>
/// The current value of every outside-service setting: what an admin saved in the database if there is something, otherwise the
/// configuration. Services read it when they are used and rebuild themselves when <see cref="Version"/> changes, so a new key
/// takes effect without restarting the API.
/// </summary>
public interface IServiceSettings
{
    /// <summary>Goes up whenever a value changes (here or, through the periodic refresh, on another instance).</summary>
    int Version { get; }

    /// <summary>False without a master key: secrets cannot be saved (and secrets already saved cannot be read).</summary>
    bool CanStoreSecrets { get; }

    /// <summary>The effective value, trimmed, or null when it is unset or blank.</summary>
    string? Get(string key);

    SettingSource SourceOf(string key);

    /// <summary>Saves the changes and makes them current. Secrets are encrypted before they are stored.</summary>
    Task SetAsync(IReadOnlyList<SettingChange> changes, CancellationToken cancellationToken = default);

    /// <summary>Reads the database again.</summary>
    Task ReloadAsync(CancellationToken cancellationToken = default);
}

/// <summary>Checks that a service accepts its current settings, with a harmless request to the provider.</summary>
public interface IIntegrationProbe
{
    /// <summary>Never throws and never includes a key in the message.</summary>
    Task<IntegrationTestDto> TestAsync(string serviceId, CancellationToken cancellationToken = default);
}

/// <summary>
/// A record of what admins did: who, what and to what, never the values involved. Kept for the admin site's "recent changes" and
/// for whatever admin actions come next.
/// </summary>
public interface IAdminAuditLog
{
    Task RecordAsync(Guid actorId, string action, string target, string? detail, CancellationToken cancellationToken = default);

    Task<IReadOnlyList<AuditEntryDto>> ListRecentAsync(string actionPrefix, int take, CancellationToken cancellationToken = default);
}

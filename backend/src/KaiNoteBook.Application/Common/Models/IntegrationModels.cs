using KaiNoteBook.Application.Common.Interfaces;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>
/// One setting as the admin sees it. A secret's <paramref name="Value"/> is only its last four characters behind dots; the whole value never
/// leaves the backend. A plain setting's value is shown as it is.
/// </summary>
public sealed record IntegrationFieldDto(string Key, string Label, bool Secret, bool Required, SettingSource Source, string? Value, string? Prefix);

/// <summary><paramref name="Configured"/> is true when every required setting has a value.</summary>
public sealed record IntegrationDto(string Id, string Name, string Description, bool Configured, IReadOnlyList<IntegrationFieldDto> Fields);

/// <summary>Who changed what, and when. Never the value.</summary>
public sealed record AuditEntryDto(DateTimeOffset At, string? Actor, string Action, string Target, string? Detail);

public sealed record IntegrationsDto(bool CanStoreSecrets, IReadOnlyList<IntegrationDto> Services, IReadOnlyList<AuditEntryDto> RecentChanges);

public sealed record IntegrationTestDto(bool Ok, string Message);

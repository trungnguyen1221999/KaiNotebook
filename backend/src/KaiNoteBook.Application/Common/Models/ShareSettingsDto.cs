using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

public sealed record SharePersonDto(string Email, ShareRole Role, string? Name, string? AvatarUrl);

public sealed record NotebookOwnerDto(string? Email, string? Name, string? AvatarUrl);

public sealed record ShareSettingsDto(LinkAccess LinkAccess, NotebookOwnerDto Owner, IReadOnlyList<SharePersonDto> People);

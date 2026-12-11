using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

public sealed record CoverDto(CoverPreset Preset, string? CustomImageKey);

/// <summary>A notebook as the client needs it — no owner-only internals (shares live in <see cref="ShareSettingsDto"/>).</summary>
public sealed record NotebookDto(Guid Id, string Title, string Emoji, CoverDto Cover, Template Template, LinkAccess LinkAccess, DateTimeOffset UpdatedAt)
{
    public static NotebookDto FromEntity(Notebook notebook) => new(
        notebook.Id,
        notebook.Title,
        notebook.Emoji,
        new CoverDto(notebook.Cover.Preset, notebook.Cover.CustomImageKey),
        notebook.DefaultTemplate,
        notebook.LinkAccess,
        notebook.UpdatedAt);
}

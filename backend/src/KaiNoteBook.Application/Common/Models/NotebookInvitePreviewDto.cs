namespace KaiNoteBook.Application.Common.Models;

/// <summary>
/// The little a signed-out visitor may see of a notebook, to show "X shared a notebook with you"
/// before they sign in. Deliberately no owner email, content or access info.
/// </summary>
public sealed record NotebookInvitePreviewDto(string Title, string Emoji, string? OwnerName);

using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>Everything needed to send the "you've been invited to a notebook" email.</summary>
public sealed record NotebookInviteEmail(
    Email To,
    Guid NotebookId,
    string NotebookTitle,
    string NotebookEmoji,
    ShareRole Role,
    string? InviterName,
    string? InviterEmail,
    bool InviteeHasAccount,
    string? Message);

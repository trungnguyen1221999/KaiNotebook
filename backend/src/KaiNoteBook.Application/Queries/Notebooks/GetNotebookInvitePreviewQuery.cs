using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>A notebook's title, emoji and owner's name for the invite sign-in page. Null if it doesn't exist.</summary>
public sealed record GetNotebookInvitePreviewQuery(Guid NotebookId) : IRequest<NotebookInvitePreviewDto?>;

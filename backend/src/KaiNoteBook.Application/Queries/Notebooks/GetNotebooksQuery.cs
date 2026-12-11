using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>A user's own notebooks, most recently updated first; <paramref name="Search"/> filters by title.</summary>
public sealed record GetNotebooksQuery(Guid OwnerId, string? Search = null) : IRequest<IReadOnlyList<NotebookDto>>;

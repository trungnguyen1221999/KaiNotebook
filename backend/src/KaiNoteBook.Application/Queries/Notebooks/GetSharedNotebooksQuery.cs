using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>Notebooks someone invited this user to by email, most recently updated first.</summary>
public sealed record GetSharedNotebooksQuery(Guid UserId, string UserEmail) : IRequest<IReadOnlyList<NotebookWithRoleDto>>;

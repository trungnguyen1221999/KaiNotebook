using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>The sample notebooks the app provides, in the order they are meant to be read. Everyone can open them; nobody can change them.</summary>
public sealed record GetSampleNotebooksQuery : IRequest<IReadOnlyList<NotebookWithRoleDto>>;

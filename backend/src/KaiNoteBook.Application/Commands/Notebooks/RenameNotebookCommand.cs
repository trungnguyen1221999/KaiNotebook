using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Renames a notebook. Only its owner may.</summary>
public sealed record RenameNotebookCommand(Guid NotebookId, Guid RequestingUserId, string Title) : IRequest<Result<NotebookDto>>;

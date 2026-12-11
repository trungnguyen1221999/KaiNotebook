using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Deletes a notebook (and its pages/elements/shares, cascading). Only its owner may.</summary>
public sealed record DeleteNotebookCommand(Guid NotebookId, Guid RequestingUserId) : IRequest<Result>;

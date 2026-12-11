using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Sets what anyone signed in with the notebook's link may do. Only the owner may.</summary>
public sealed record SetLinkAccessCommand(Guid NotebookId, Guid RequestingUserId, LinkAccess Access) : IRequest<Result>;

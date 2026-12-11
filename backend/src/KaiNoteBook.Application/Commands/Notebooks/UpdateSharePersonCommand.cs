using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Notebooks;

/// <summary>Changes an invited person's role, or removes their access when <paramref name="NewRole"/> is null. Only the owner may.</summary>
public sealed record UpdateSharePersonCommand(Guid NotebookId, Guid RequestingUserId, string Email, ShareRole? NewRole) : IRequest<Result>;

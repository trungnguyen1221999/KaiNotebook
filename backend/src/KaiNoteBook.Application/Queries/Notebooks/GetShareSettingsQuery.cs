using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Notebooks;

/// <summary>Who has access to a notebook and its link access. Null unless the requester is the owner.</summary>
public sealed record GetShareSettingsQuery(Guid NotebookId, Guid RequestingUserId) : IRequest<ShareSettingsDto?>;

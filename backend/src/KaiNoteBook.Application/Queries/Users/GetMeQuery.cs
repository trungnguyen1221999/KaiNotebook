using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Users;

/// <summary>The caller's own account, or null if it no longer exists.</summary>
public sealed record GetMeQuery(Guid UserId) : IRequest<MeDto?>;

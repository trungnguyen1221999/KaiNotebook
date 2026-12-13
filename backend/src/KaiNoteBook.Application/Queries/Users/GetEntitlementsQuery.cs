using KaiNoteBook.Application.Common.Models;
using MediatR;

namespace KaiNoteBook.Application.Queries.Users;

/// <summary>The caller's plan and how much of it they have used, or null if the account no longer exists.</summary>
public sealed record GetEntitlementsQuery(Guid UserId) : IRequest<EntitlementsDto?>;

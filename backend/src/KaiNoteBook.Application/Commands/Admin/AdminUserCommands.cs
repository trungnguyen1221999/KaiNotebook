using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Admin;

/// <summary>Gives a user the Pro plan for <paramref name="Days"/> days without paying (replacing an earlier gift).</summary>
public sealed record GrantProCommand(Guid ActorId, Guid UserId, int Days) : IRequest<Result>;

/// <summary>Takes back a Pro plan given by an admin, at once. A plan the user pays for is not affected.</summary>
public sealed record RevokeProCommand(Guid ActorId, Guid UserId) : IRequest<Result>;

/// <summary>Makes a user an admin, or takes the admin role away.</summary>
public sealed record ChangeRoleCommand(Guid ActorId, Guid UserId, Role Role) : IRequest<Result>;

/// <summary>Permanently deletes another user's account and everything they own, as the user could themselves. Cannot be undone.</summary>
public sealed record DeleteUserCommand(Guid ActorId, Guid UserId) : IRequest<Result>;

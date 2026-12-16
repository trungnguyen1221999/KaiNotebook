using KaiNoteBook.Application.Commands.Users;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Admin;

public sealed class GrantProCommandHandler : IRequestHandler<GrantProCommand, Result>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminAuditLog _audit;
    private readonly IUserNotifier _notices;
    private readonly TimeProvider _clock;

    public GrantProCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IAdminAuditLog audit, IUserNotifier notices, TimeProvider clock)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _audit = audit;
        _notices = notices;
        _clock = clock;
    }

    public async Task<Result> Handle(GrantProCommand request, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);

        try
        {
            user.GrantComplimentaryPro(request.Days, _clock.GetUtcNow());
        }
        catch (DomainException ex)
        {
            return Result.Failure(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        var until = user.ComplimentaryProUntil!.Value;
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.ProGranted, user.Id.ToString(), $"{request.Days} days, until {until:yyyy-MM-dd}", CancellationToken.None);
        await _notices.NotifyAsync(user.Id, UserEventKind.PlanChanged, $"You've been given the Pro plan until {until:d MMM yyyy}.", "/dashboard/settings/billing", CancellationToken.None);
        return Result.Success();
    }
}

public sealed class RevokeProCommandHandler : IRequestHandler<RevokeProCommand, Result>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminAuditLog _audit;
    private readonly IUserNotifier _notices;

    public RevokeProCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IAdminAuditLog audit, IUserNotifier notices)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _audit = audit;
        _notices = notices;
    }

    public async Task<Result> Handle(RevokeProCommand request, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);
        // Nothing was given, so nothing changes and nothing is recorded.
        if (user.ComplimentaryProUntil is null) return Result.Success();

        user.RevokeComplimentaryPro();
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.ProRevoked, user.Id.ToString(), null, CancellationToken.None);
        await _notices.NotifyAsync(user.Id, UserEventKind.PlanChanged, "The Pro plan you were given has ended.", "/dashboard/settings/billing", CancellationToken.None);
        return Result.Success();
    }
}

public sealed class ChangeRoleCommandHandler : IRequestHandler<ChangeRoleCommand, Result>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminEmailPolicy _adminEmails;
    private readonly IAdminAuditLog _audit;

    public ChangeRoleCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IAdminEmailPolicy adminEmails, IAdminAuditLog audit)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _adminEmails = adminEmails;
        _audit = audit;
    }

    public async Task<Result> Handle(ChangeRoleCommand request, CancellationToken cancellationToken)
    {
        // Nobody can change their own role: an admin can't lock themselves out, and a slip can't leave the site with no admin.
        if (request.ActorId == request.UserId) return Result.Failure(AdminActionErrors.CannotChangeOwnRole);

        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);
        if (user.Role == request.Role) return Result.Success();
        // A demo account is made by the demo button only, and a real one can't be turned into one.
        if (user.IsDemo || request.Role == Role.DemoAdmin) return Result.Failure(AdminActionErrors.DemoRole);

        if (request.Role == Role.Member)
        {
            // An address on the list would be made an admin again at its next sign-in, so the list is where that is changed.
            if (user.Email is { } email && _adminEmails.IsAdminEmail(email)) return Result.Failure(AdminActionErrors.AdminFromList);
            user.DemoteToMember();
        }
        else
        {
            try
            {
                user.MakeAdminByHand();
            }
            catch (DomainException ex)
            {
                return Result.Failure(ex.Message);
            }
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.RoleChanged, user.Id.ToString(), request.Role == Role.Admin ? "Member → Admin" : "Admin → Member", CancellationToken.None);
        return Result.Success();
    }
}

public sealed class DeleteUserCommandHandler : IRequestHandler<DeleteUserCommand, Result>
{
    private readonly IRepository<User> _users;
    private readonly ISender _sender;
    private readonly IAdminAuditLog _audit;

    public DeleteUserCommandHandler(IRepository<User> users, ISender sender, IAdminAuditLog audit)
    {
        _users = users;
        _sender = sender;
        _audit = audit;
    }

    public async Task<Result> Handle(DeleteUserCommand request, CancellationToken cancellationToken)
    {
        if (request.ActorId == request.UserId) return Result.Failure(AdminActionErrors.CannotDeleteSelf);

        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);
        if (user.Role == Role.Admin) return Result.Failure(AdminActionErrors.CannotDeleteAdmin);

        var accountType = user.AccountType;
        // The same use case the person's own "Delete account" runs: it ends a subscription first and cleans up their files.
        var result = await _sender.Send(new DeleteAccountCommand(request.UserId), cancellationToken);
        if (result.IsFailure) return result;

        // Only the id is kept: the log must not keep what the deletion was meant to remove.
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.UserDeleted, request.UserId.ToString(), $"{accountType} account", CancellationToken.None);
        return Result.Success();
    }
}

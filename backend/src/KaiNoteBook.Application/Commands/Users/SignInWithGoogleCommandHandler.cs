using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class SignInWithGoogleCommandHandler : IRequestHandler<SignInWithGoogleCommand, AuthResult>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminEmailPolicy _adminEmailPolicy;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;
    private readonly ILiveNotifier _live;

    public SignInWithGoogleCommandHandler(
        IRepository<User> users,
        IUnitOfWork unitOfWork,
        IAdminEmailPolicy adminEmailPolicy,
        IJwtTokenGenerator jwtTokenGenerator,
        ILiveNotifier live)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _adminEmailPolicy = adminEmailPolicy;
        _jwtTokenGenerator = jwtTokenGenerator;
        _live = live;
    }

    public async Task<AuthResult> Handle(SignInWithGoogleCommand request, CancellationToken cancellationToken)
    {
        var email = Email.Create(request.Email);
        var existing = await _users.FirstOrDefaultAsync(new UserByGoogleIdSpecification(request.GoogleId), cancellationToken);

        string? signup = null;
        var user = existing;
        if (user is not null)
        {
            user.UpdateGoogleProfile(request.Name, request.AvatarUrl);
        }
        else if (request.GuestToken is not null
            && await _users.FirstOrDefaultAsync(new UserByGuestTokenSpecification(request.GuestToken), cancellationToken) is { } guest)
        {
            guest.UpgradeToGoogle(request.GoogleId, email, request.Name, request.AvatarUrl);
            user = guest;
            signup = "A guest signed in with Google";
        }
        else
        {
            user = User.CreateFromGoogle(request.GoogleId, email, request.Name, request.AvatarUrl);
            _users.Add(user);
            signup = "New sign-up with Google";
        }

        // The Admin:Emails list is the source of truth for the addresses on it: they are admins, and stop being admins when taken off it.
        // Someone an admin made an admin by hand is not on the list and stays one until an admin takes the role away.
        var shouldBeAdmin = _adminEmailPolicy.IsAdminEmail(email);
        if (shouldBeAdmin && (user.Role != Role.Admin || user.AdminGrantedByHand)) user.PromoteToAdmin();
        else if (!shouldBeAdmin && user.Role == Role.Admin && !user.AdminGrantedByHand) user.DemoteToMember();

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        if (signup is not null) _live.Publish(LiveEventKind.Signup, signup);

        var token = _jwtTokenGenerator.GenerateToken(user);
        return new AuthResult(user.Id, token, GuestToken: null);
    }
}

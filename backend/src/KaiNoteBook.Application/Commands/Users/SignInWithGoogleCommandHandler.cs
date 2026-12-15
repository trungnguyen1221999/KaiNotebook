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

    public SignInWithGoogleCommandHandler(
        IRepository<User> users,
        IUnitOfWork unitOfWork,
        IAdminEmailPolicy adminEmailPolicy,
        IJwtTokenGenerator jwtTokenGenerator)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _adminEmailPolicy = adminEmailPolicy;
        _jwtTokenGenerator = jwtTokenGenerator;
    }

    public async Task<AuthResult> Handle(SignInWithGoogleCommand request, CancellationToken cancellationToken)
    {
        var email = Email.Create(request.Email);
        var existing = await _users.FirstOrDefaultAsync(new UserByGoogleIdSpecification(request.GoogleId), cancellationToken);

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
        }
        else
        {
            user = User.CreateFromGoogle(request.GoogleId, email, request.Name, request.AvatarUrl);
            _users.Add(user);
        }

        // The Admin:Emails list is the source of truth: an address on it is an admin, one that was taken off it is not.
        var shouldBeAdmin = _adminEmailPolicy.IsAdminEmail(email);
        if (shouldBeAdmin && user.Role != Role.Admin) user.PromoteToAdmin();
        else if (!shouldBeAdmin && user.Role == Role.Admin) user.DemoteToMember();

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var token = _jwtTokenGenerator.GenerateToken(user);
        return new AuthResult(user.Id, token, GuestToken: null);
    }
}

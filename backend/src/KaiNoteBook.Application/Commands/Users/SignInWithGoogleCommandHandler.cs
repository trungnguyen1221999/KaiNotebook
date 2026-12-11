using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class SignInWithGoogleCommandHandler : IRequestHandler<SignInWithGoogleCommand, AuthResult>
{
    private readonly IUserRepository _userRepository;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminEmailPolicy _adminEmailPolicy;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;

    public SignInWithGoogleCommandHandler(
        IUserRepository userRepository,
        IUnitOfWork unitOfWork,
        IAdminEmailPolicy adminEmailPolicy,
        IJwtTokenGenerator jwtTokenGenerator)
    {
        _userRepository = userRepository;
        _unitOfWork = unitOfWork;
        _adminEmailPolicy = adminEmailPolicy;
        _jwtTokenGenerator = jwtTokenGenerator;
    }

    public async Task<AuthResult> Handle(SignInWithGoogleCommand request, CancellationToken cancellationToken)
    {
        var email = Email.Create(request.Email);
        var existing = await _userRepository.FindByGoogleIdAsync(request.GoogleId, cancellationToken);

        var user = existing;
        if (user is not null)
        {
            user.UpdateGoogleProfile(request.Name, request.AvatarUrl);
        }
        else if (request.GuestToken is not null
            && await _userRepository.FindByGuestTokenAsync(request.GuestToken, cancellationToken) is { } guest)
        {
            guest.UpgradeToGoogle(request.GoogleId, email, request.Name, request.AvatarUrl);
            user = guest;
        }
        else
        {
            user = User.CreateFromGoogle(request.GoogleId, email, request.Name, request.AvatarUrl);
            _userRepository.Add(user);
        }

        if (user.Role != Role.Admin && _adminEmailPolicy.IsAdminEmail(email))
            user.PromoteToAdmin();

        await _unitOfWork.SaveChangesAsync(cancellationToken);

        var token = _jwtTokenGenerator.GenerateToken(user);
        return new AuthResult(user.Id, token, GuestToken: null);
    }
}

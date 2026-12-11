using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class SignInAsGuestCommandHandler : IRequestHandler<SignInAsGuestCommand, AuthResult>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;

    public SignInAsGuestCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IJwtTokenGenerator jwtTokenGenerator)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _jwtTokenGenerator = jwtTokenGenerator;
    }

    public async Task<AuthResult> Handle(SignInAsGuestCommand request, CancellationToken cancellationToken)
    {
        var user = request.ExistingGuestToken is not null
            ? await _users.FirstOrDefaultAsync(new UserByGuestTokenSpecification(request.ExistingGuestToken), cancellationToken)
            : null;

        if (user is null)
        {
            user = User.CreateGuest();
            _users.Add(user);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
        }

        var token = _jwtTokenGenerator.GenerateToken(user);
        return new AuthResult(user.Id, token, user.GuestToken);
    }
}

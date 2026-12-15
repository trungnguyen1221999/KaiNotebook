using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Users;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class SignInAsGuestCommandHandler : IRequestHandler<SignInAsGuestCommand, Result<AuthResult>>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;
    private readonly IGuestSignupLimiter _limiter;
    private readonly ILiveNotifier _live;

    public SignInAsGuestCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IJwtTokenGenerator jwtTokenGenerator, IGuestSignupLimiter limiter, ILiveNotifier live)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _jwtTokenGenerator = jwtTokenGenerator;
        _limiter = limiter;
        _live = live;
    }

    public async Task<Result<AuthResult>> Handle(SignInAsGuestCommand request, CancellationToken cancellationToken)
    {
        var user = request.ExistingGuestToken is not null
            ? await _users.FirstOrDefaultAsync(new UserByGuestTokenSpecification(request.ExistingGuestToken), cancellationToken)
            : null;

        if (user is null)
        {
            // Asked only here, when an account really is about to be made, so a guest with a valid token is never counted
            // and a made-up token can't be used to get around the limit.
            if (!_limiter.TryAcquire(request.ClientKey)) return Result.Failure<AuthResult>(RateLimitErrors.TooManyGuests);

            user = User.CreateGuest();
            _users.Add(user);
            await _unitOfWork.SaveChangesAsync(cancellationToken);
            _live.Publish(LiveEventKind.Signup, "New guest account");
        }

        var token = _jwtTokenGenerator.GenerateToken(user);
        return Result.Success(new AuthResult(user.Id, token, user.GuestToken));
    }
}

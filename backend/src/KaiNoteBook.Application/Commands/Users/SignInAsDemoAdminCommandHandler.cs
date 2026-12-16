using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class SignInAsDemoAdminCommandHandler : IRequestHandler<SignInAsDemoAdminCommand, Result<AuthResult>>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IJwtTokenGenerator _jwtTokenGenerator;
    private readonly IGuestSignupLimiter _limiter;
    private readonly DemoOptions _options;

    public SignInAsDemoAdminCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork, IJwtTokenGenerator jwtTokenGenerator, IGuestSignupLimiter limiter, DemoOptions options)
    {
        _users = users;
        _unitOfWork = unitOfWork;
        _jwtTokenGenerator = jwtTokenGenerator;
        _limiter = limiter;
        _options = options;
    }

    public async Task<Result<AuthResult>> Handle(SignInAsDemoAdminCommand request, CancellationToken cancellationToken)
    {
        if (!_options.AdminEnabled) return Result.Failure<AuthResult>(DemoErrors.Disabled);
        // Counted under its own key, so demos and guest sign-ups don't use up each other's per-client share.
        if (!_limiter.TryAcquire($"demo:{request.ClientKey}")) return Result.Failure<AuthResult>(DemoErrors.TooMany);

        var user = User.CreateDemoAdmin();
        _users.Add(user);
        await _unitOfWork.SaveChangesAsync(cancellationToken);

        return Result.Success(new AuthResult(user.Id, _jwtTokenGenerator.GenerateToken(user), null));
    }
}

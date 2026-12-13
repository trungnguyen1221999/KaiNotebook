using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

public sealed class UpdateNotificationPreferencesCommandHandler : IRequestHandler<UpdateNotificationPreferencesCommand, Result<MeDto>>
{
    private readonly IRepository<User> _users;
    private readonly IUnitOfWork _unitOfWork;

    public UpdateNotificationPreferencesCommandHandler(IRepository<User> users, IUnitOfWork unitOfWork)
    {
        _users = users;
        _unitOfWork = unitOfWork;
    }

    public async Task<Result<MeDto>> Handle(UpdateNotificationPreferencesCommand request, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(request.UserId, cancellationToken);
        if (user is null) return Result.Failure<MeDto>(UserApplicationErrors.NotFound);

        user.SetNotificationPreferences(request.NotifyOnShare, request.NotifyOnTaskRun);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        return Result.Success(MeDto.From(user));
    }
}

using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Users;

/// <summary>Turns the caller's email notifications on or off; a null switch is left as it is.</summary>
public sealed record UpdateNotificationPreferencesCommand(Guid UserId, bool? NotifyOnShare, bool? NotifyOnTaskRun) : IRequest<Result<MeDto>>;

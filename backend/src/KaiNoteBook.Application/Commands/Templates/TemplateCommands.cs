using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Templates;

/// <remarks><c>ActorIsDemo</c> is set for the admin demo's account, which may only change templates it made, can't offer one, and holds only a few.</remarks>
/// <summary>Makes a template. It starts as a draft nobody can choose until it is published.</summary>
public sealed record CreateTemplateCommand(Guid ActorId, TemplateInput Input, bool ActorIsDemo = false) : IRequest<Result<AdminTemplateDto>>;

/// <summary>Changes what a template is called and how it looks. Pages that use it follow at once.</summary>
public sealed record UpdateTemplateCommand(Guid ActorId, Guid TemplateId, TemplateInput Input, bool ActorIsDemo = false) : IRequest<Result<AdminTemplateDto>>;

/// <summary>Offers a template to everyone (published) or stops offering it. Pages that already use it keep working either way.</summary>
public sealed record SetTemplatePublishedCommand(Guid ActorId, Guid TemplateId, bool Published, bool ActorIsDemo = false) : IRequest<Result<AdminTemplateDto>>;

/// <summary>Deletes a template nobody uses. One in use is refused: unpublish it instead.</summary>
public sealed record DeleteTemplateCommand(Guid ActorId, Guid TemplateId, bool ActorIsDemo = false) : IRequest<Result>;

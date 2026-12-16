using KaiNoteBook.Application.Commands.Admin;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Application.Specifications.Templates;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Templates;
using MediatR;

namespace KaiNoteBook.Application.Commands.Templates;

public sealed class CreateTemplateCommandHandler : IRequestHandler<CreateTemplateCommand, Result<AdminTemplateDto>>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminAuditLog _audit;
    private readonly DemoOptions _demo;

    public CreateTemplateCommandHandler(IRepository<CustomTemplate> templates, IUnitOfWork unitOfWork, IAdminAuditLog audit, DemoOptions demo)
    {
        _templates = templates;
        _unitOfWork = unitOfWork;
        _audit = audit;
        _demo = demo;
    }

    public async Task<Result<AdminTemplateDto>> Handle(CreateTemplateCommand request, CancellationToken cancellationToken)
    {
        if (request.ActorIsDemo && (await _templates.ListAsync(new TemplatesByCreatorSpecification(request.ActorId), cancellationToken)).Count >= _demo.MaxTemplates)
            return Result.Failure<AdminTemplateDto>(DemoErrors.TooManyTemplates(_demo.MaxTemplates));

        CustomTemplate template;
        try
        {
            var input = request.Input;
            template = CustomTemplate.Create(input.Name, input.Description, input.Category, input.Emoji, input.Spec.ToDomain(), request.ActorId);
        }
        catch (DomainException ex)
        {
            return Result.Failure<AdminTemplateDto>(ex.Message);
        }

        _templates.Add(template);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.TemplateCreated, template.Id.ToString(), template.Name, CancellationToken.None);
        return Result.Success(new AdminTemplateDto(CustomTemplateDto.From(template), new TemplateUsage(0, 0), template.UpdatedAt));
    }
}

/// <summary>What the admin demo may touch: a template it made itself, never a built-in or one that is already offered.</summary>
file static class DemoTemplateRule
{
    public static bool MayChange(CustomTemplate template, Guid actorId) => !template.IsBuiltIn && !template.Published && template.CreatedBy == actorId;
}

public sealed class UpdateTemplateCommandHandler : IRequestHandler<UpdateTemplateCommand, Result<AdminTemplateDto>>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminReadStore _store;
    private readonly IAdminAuditLog _audit;

    public UpdateTemplateCommandHandler(IRepository<CustomTemplate> templates, IUnitOfWork unitOfWork, IAdminReadStore store, IAdminAuditLog audit)
    {
        _templates = templates;
        _unitOfWork = unitOfWork;
        _store = store;
        _audit = audit;
    }

    public async Task<Result<AdminTemplateDto>> Handle(UpdateTemplateCommand request, CancellationToken cancellationToken)
    {
        var template = await _templates.FindByIdAsync(request.TemplateId, cancellationToken);
        if (template is null) return Result.Failure<AdminTemplateDto>(TemplateApplicationErrors.NotFound);
        if (request.ActorIsDemo && !DemoTemplateRule.MayChange(template, request.ActorId)) return Result.Failure<AdminTemplateDto>(DemoErrors.NotYours);

        var before = template.Version;
        try
        {
            var input = request.Input;
            template.Update(input.Name, input.Description, input.Category, input.Emoji, input.Spec.ToDomain());
        }
        catch (DomainException ex)
        {
            return Result.Failure<AdminTemplateDto>(ex.Message);
        }

        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.TemplateUpdated, template.Id.ToString(), template.Version == before ? template.Name : $"{template.Name} (version {template.Version})", CancellationToken.None);

        var usage = await _store.GetTemplateUsageAsync([template.Id], cancellationToken);
        return Result.Success(new AdminTemplateDto(CustomTemplateDto.From(template), usage.GetValueOrDefault(template.Id, new TemplateUsage(0, 0)), template.UpdatedAt));
    }
}

public sealed class SetTemplatePublishedCommandHandler : IRequestHandler<SetTemplatePublishedCommand, Result<AdminTemplateDto>>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminReadStore _store;
    private readonly IAdminAuditLog _audit;

    public SetTemplatePublishedCommandHandler(IRepository<CustomTemplate> templates, IUnitOfWork unitOfWork, IAdminReadStore store, IAdminAuditLog audit)
    {
        _templates = templates;
        _unitOfWork = unitOfWork;
        _store = store;
        _audit = audit;
    }

    public async Task<Result<AdminTemplateDto>> Handle(SetTemplatePublishedCommand request, CancellationToken cancellationToken)
    {
        if (request.ActorIsDemo) return Result.Failure<AdminTemplateDto>(DemoErrors.NotAllowed);

        var template = await _templates.FindByIdAsync(request.TemplateId, cancellationToken);
        if (template is null) return Result.Failure<AdminTemplateDto>(TemplateApplicationErrors.NotFound);

        if (template.Published != request.Published)
        {
            if (request.Published) template.Publish();
            else template.Unpublish();

            await _unitOfWork.SaveChangesAsync(cancellationToken);
            await _audit.RecordAsync(request.ActorId, request.Published ? AdminAuditActions.TemplatePublished : AdminAuditActions.TemplateUnpublished, template.Id.ToString(), template.Name, CancellationToken.None);
        }

        var usage = await _store.GetTemplateUsageAsync([template.Id], cancellationToken);
        return Result.Success(new AdminTemplateDto(CustomTemplateDto.From(template), usage.GetValueOrDefault(template.Id, new TemplateUsage(0, 0)), template.UpdatedAt));
    }
}

public sealed class DeleteTemplateCommandHandler : IRequestHandler<DeleteTemplateCommand, Result>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IUnitOfWork _unitOfWork;
    private readonly IAdminReadStore _store;
    private readonly IAdminAuditLog _audit;

    public DeleteTemplateCommandHandler(IRepository<CustomTemplate> templates, IUnitOfWork unitOfWork, IAdminReadStore store, IAdminAuditLog audit)
    {
        _templates = templates;
        _unitOfWork = unitOfWork;
        _store = store;
        _audit = audit;
    }

    public async Task<Result> Handle(DeleteTemplateCommand request, CancellationToken cancellationToken)
    {
        var template = await _templates.FindByIdAsync(request.TemplateId, cancellationToken);
        if (template is null) return Result.Failure(TemplateApplicationErrors.NotFound);
        if (template.IsBuiltIn) return Result.Failure(TemplateApplicationErrors.BuiltIn);
        if (request.ActorIsDemo && !DemoTemplateRule.MayChange(template, request.ActorId)) return Result.Failure(DemoErrors.NotYours);

        // Deleting a template that pages use would change how those pages look under the people who wrote on them.
        var usage = (await _store.GetTemplateUsageAsync([template.Id], cancellationToken)).GetValueOrDefault(template.Id, new TemplateUsage(0, 0));
        if (usage.InUse) return Result.Failure(TemplateApplicationErrors.InUse(usage.Notebooks, usage.Pages));

        var name = template.Name;
        _templates.Remove(template);
        await _unitOfWork.SaveChangesAsync(cancellationToken);
        await _audit.RecordAsync(request.ActorId, AdminAuditActions.TemplateDeleted, request.TemplateId.ToString(), name, CancellationToken.None);
        return Result.Success();
    }
}

using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Specifications.Templates;
using KaiNoteBook.Domain.Templates;
using MediatR;

namespace KaiNoteBook.Application.Queries.Templates;

/// <summary>The admin-made templates people can choose.</summary>
public sealed record ListTemplatesQuery : IRequest<IReadOnlyList<CustomTemplateDto>>;

/// <summary>Every admin-made template, with where it is used, for the admin's list.</summary>
public sealed record ListAdminTemplatesQuery : IRequest<IReadOnlyList<AdminTemplateDto>>;

/// <summary>One admin-made template with where it is used, or null if there is none.</summary>
public sealed record GetAdminTemplateQuery(Guid Id) : IRequest<AdminTemplateDto?>;

public sealed class ListTemplatesQueryHandler : IRequestHandler<ListTemplatesQuery, IReadOnlyList<CustomTemplateDto>>
{
    private readonly IRepository<CustomTemplate> _templates;

    public ListTemplatesQueryHandler(IRepository<CustomTemplate> templates)
    {
        _templates = templates;
    }

    public async Task<IReadOnlyList<CustomTemplateDto>> Handle(ListTemplatesQuery request, CancellationToken cancellationToken) =>
        [.. (await _templates.ListAsync(new PublishedTemplatesSpecification(), cancellationToken)).Select(CustomTemplateDto.From)];
}

public sealed class ListAdminTemplatesQueryHandler : IRequestHandler<ListAdminTemplatesQuery, IReadOnlyList<AdminTemplateDto>>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IAdminReadStore _store;

    public ListAdminTemplatesQueryHandler(IRepository<CustomTemplate> templates, IAdminReadStore store)
    {
        _templates = templates;
        _store = store;
    }

    public async Task<IReadOnlyList<AdminTemplateDto>> Handle(ListAdminTemplatesQuery request, CancellationToken cancellationToken)
    {
        var all = await _templates.ListAsync(new AllTemplatesSpecification(), cancellationToken);
        var usage = await _store.GetTemplateUsageAsync([.. all.Select(t => t.Id)], cancellationToken);
        return [.. all.Select(t => new AdminTemplateDto(CustomTemplateDto.From(t), usage.GetValueOrDefault(t.Id, new TemplateUsage(0, 0)), t.UpdatedAt))];
    }
}

public sealed class GetAdminTemplateQueryHandler : IRequestHandler<GetAdminTemplateQuery, AdminTemplateDto?>
{
    private readonly IRepository<CustomTemplate> _templates;
    private readonly IAdminReadStore _store;

    public GetAdminTemplateQueryHandler(IRepository<CustomTemplate> templates, IAdminReadStore store)
    {
        _templates = templates;
        _store = store;
    }

    public async Task<AdminTemplateDto?> Handle(GetAdminTemplateQuery request, CancellationToken cancellationToken)
    {
        var template = await _templates.FindByIdAsync(request.Id, cancellationToken);
        if (template is null) return null;

        var usage = await _store.GetTemplateUsageAsync([template.Id], cancellationToken);
        return new AdminTemplateDto(CustomTemplateDto.From(template), usage.GetValueOrDefault(template.Id, new TemplateUsage(0, 0)), template.UpdatedAt);
    }
}

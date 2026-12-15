using KaiNoteBook.Application.Commands.Integrations;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Integrations;
using MediatR;

namespace KaiNoteBook.Application.Queries.Admin;

/// <summary>Every outside service with its settings (secrets masked), and the latest changes to them.</summary>
public sealed record GetIntegrationsQuery : IRequest<IntegrationsDto>
{
    public const int RecentChanges = 15;
}

public sealed class GetIntegrationsQueryHandler : IRequestHandler<GetIntegrationsQuery, IntegrationsDto>
{
    private readonly IServiceSettings _settings;
    private readonly IAdminAuditLog _audit;

    public GetIntegrationsQueryHandler(IServiceSettings settings, IAdminAuditLog audit)
    {
        _settings = settings;
        _audit = audit;
    }

    public async Task<IntegrationsDto> Handle(GetIntegrationsQuery request, CancellationToken cancellationToken)
    {
        var services = IntegrationCatalog.Services.Select(s => IntegrationRules.Describe(s, _settings)).ToList();
        var recent = await _audit.ListRecentAsync(UpdateIntegrationCommandHandler.AuditAction, GetIntegrationsQuery.RecentChanges, cancellationToken);
        return new IntegrationsDto(_settings.CanStoreSecrets, services, recent);
    }
}

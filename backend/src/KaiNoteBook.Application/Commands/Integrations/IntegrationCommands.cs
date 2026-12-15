using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Integrations;
using KaiNoteBook.Domain.Common;
using MediatR;

namespace KaiNoteBook.Application.Commands.Integrations;

/// <summary>
/// Changes the settings of one outside service. <paramref name="Values"/> maps a configuration key to its new value: a value sets it,
/// an empty string removes the admin's value (so the configuration applies again), and a key left out, or null, is not touched.
/// </summary>
public sealed record UpdateIntegrationCommand(Guid ActorId, string ServiceId, IReadOnlyDictionary<string, string?> Values) : IRequest<Result<IntegrationDto>>;

/// <summary>Asks the service's provider to accept the current settings, with a harmless request.</summary>
public sealed record TestIntegrationCommand(string ServiceId) : IRequest<Result<IntegrationTestDto>>;

public sealed class UpdateIntegrationCommandHandler : IRequestHandler<UpdateIntegrationCommand, Result<IntegrationDto>>
{
    /// <summary>What the audit log calls these, so the page can find them.</summary>
    public const string AuditAction = "integration.changed";

    private readonly IServiceSettings _settings;
    private readonly IAdminAuditLog _audit;

    public UpdateIntegrationCommandHandler(IServiceSettings settings, IAdminAuditLog audit)
    {
        _settings = settings;
        _audit = audit;
    }

    public async Task<Result<IntegrationDto>> Handle(UpdateIntegrationCommand request, CancellationToken cancellationToken)
    {
        var service = IntegrationCatalog.Find(request.ServiceId);
        if (service is null) return Result.Failure<IntegrationDto>(IntegrationErrors.UnknownService);

        // Everything is checked before anything is saved, so a bad value in one field changes nothing.
        var changes = new List<SettingChange>();
        foreach (var (key, raw) in request.Values)
        {
            if (raw is null) continue;
            var field = service.Fields.FirstOrDefault(f => f.Key == key);
            if (field is null) return Result.Failure<IntegrationDto>(IntegrationErrors.UnknownSetting);

            var value = raw.Trim();
            if (value.Length > 0)
            {
                if (IntegrationRules.Validate(field, value) is { } problem) return Result.Failure<IntegrationDto>(problem);
                if (field.Secret && !_settings.CanStoreSecrets) return Result.Failure<IntegrationDto>(IntegrationErrors.NoMasterKey);
            }

            changes.Add(new SettingChange(key, value.Length == 0 ? null : value, field.Secret));
        }

        if (changes.Count > 0)
        {
            await _settings.SetAsync(changes, cancellationToken);
            // Who changed which setting, and whether it was set or reset: never the value.
            foreach (var change in changes) await _audit.RecordAsync(request.ActorId, AuditAction, change.Key, change.Value is null ? "reset" : "set", cancellationToken);
        }

        return Result.Success(IntegrationRules.Describe(service, _settings));
    }
}

public sealed class TestIntegrationCommandHandler : IRequestHandler<TestIntegrationCommand, Result<IntegrationTestDto>>
{
    private readonly IIntegrationProbe _probe;

    public TestIntegrationCommandHandler(IIntegrationProbe probe)
    {
        _probe = probe;
    }

    public async Task<Result<IntegrationTestDto>> Handle(TestIntegrationCommand request, CancellationToken cancellationToken)
    {
        if (IntegrationCatalog.Find(request.ServiceId) is null) return Result.Failure<IntegrationTestDto>(IntegrationErrors.UnknownService);
        return Result.Success(await _probe.TestAsync(request.ServiceId, cancellationToken));
    }
}

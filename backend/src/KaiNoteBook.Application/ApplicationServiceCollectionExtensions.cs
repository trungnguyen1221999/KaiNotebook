using MediatR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace KaiNoteBook.Application;

/// <summary>Wires up the Application layer: MediatR, scanning this assembly for handlers (commands, queries, domain event handlers).</summary>
public static class ApplicationServiceCollectionExtensions
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddMediatR(cfg => {
            cfg.RegisterServicesFromAssembly(typeof(ApplicationServiceCollectionExtensions).Assembly);
            cfg.AddOpenBehavior(typeof(Demo.DemoPrivacyBehavior<,>));
        });
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<Ai.SearchTools>();
        services.AddScoped<Scheduling.TaskDtoFactory>();
        services.AddScoped<Scheduling.ScheduledTaskRunner>();
        services.AddScoped<Billing.EntitlementService>();
        services.AddSingleton<Billing.PlanCatalog>();
        services.AddSingleton<Domain.Billing.RevenueCalculator>();
        services.AddScoped<Documents.DocumentExtractor>();
        return services;
    }
}

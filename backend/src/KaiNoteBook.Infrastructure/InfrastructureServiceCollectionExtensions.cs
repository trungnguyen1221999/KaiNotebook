using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure.Emailing;
using KaiNoteBook.Infrastructure.Events;
using KaiNoteBook.Infrastructure.Identity;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace KaiNoteBook.Infrastructure;

/// <summary>Wires up everything this layer provides: persistence (EF Core/Npgsql) and the domain event dispatcher.</summary>
public static class InfrastructureServiceCollectionExtensions
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<ApplicationDbContext>(options =>
            options.UseNpgsql(configuration.GetConnectionString(AppSettings.ConnectionStrings.Default)));

        services.AddScoped<IUnitOfWork, UnitOfWork>();
        services.AddScoped<IDomainEventDispatcher, MediatRDomainEventDispatcher>();
        services.AddScoped<IEmailSender, NoOpEmailSender>();
        services.AddSingleton<IAdminEmailPolicy, ConfiguredAdminEmailPolicy>();
        services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();

        return services;
    }
}

using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure.ExternalServices.Emailing;
using KaiNoteBook.Infrastructure.ExternalServices.Storage;
using Amazon.S3;
using KaiNoteBook.Infrastructure.Events;
using KaiNoteBook.Infrastructure.Identity;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SendGrid;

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
        services.AddEmailSender(configuration);
        services.AddFileStorage(configuration);
        services.AddSingleton<IAdminEmailPolicy, ConfiguredAdminEmailPolicy>();
        services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();

        return services;
    }

    /// <summary>S3 when all its settings are configured; otherwise a storage that fails clearly, so the API still starts without it.</summary>
    private static IServiceCollection AddFileStorage(this IServiceCollection services, IConfiguration configuration)
    {
        var endpoint = configuration[AppSettings.S3.Endpoint];
        var region = configuration[AppSettings.S3.Region];
        var bucket = configuration[AppSettings.S3.Bucket];
        var accessKeyId = configuration[AppSettings.S3.AccessKeyId];
        var secretAccessKey = configuration[AppSettings.S3.SecretAccessKey];

        if (string.IsNullOrWhiteSpace(endpoint) || string.IsNullOrWhiteSpace(region) || string.IsNullOrWhiteSpace(bucket)
            || string.IsNullOrWhiteSpace(accessKeyId) || string.IsNullOrWhiteSpace(secretAccessKey))
        {
            services.AddSingleton<IFileStorage, NotConfiguredFileStorage>();
            return services;
        }

        var options = new S3Options(endpoint, region, bucket, accessKeyId, secretAccessKey);
        services.AddSingleton(options);
        services.AddSingleton(_ => S3FileStorage.CreateClient(options));
        services.AddSingleton<IFileStorage, S3FileStorage>();
        return services;
    }

    /// <summary>SendGrid when an API key is configured; otherwise a sender that only logs, so local development needs no provider.</summary>
    private static IServiceCollection AddEmailSender(this IServiceCollection services, IConfiguration configuration)
    {
        var apiKey = configuration[AppSettings.SendGrid.ApiKey];
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            services.AddScoped<IEmailSender, NoOpEmailSender>();
            return services;
        }

        var options = new SendGridOptions(
            apiKey,
            configuration[AppSettings.SendGrid.FromEmail]
                ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.SendGrid.FromEmail}"),
            configuration[AppSettings.SendGrid.FromName] ?? "Kai NoteBook",
            (configuration[AppSettings.Frontend.Origin]
                ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Frontend.Origin}")).TrimEnd('/'));

        services.AddSingleton(options);
        services.AddSingleton<ISendGridClient>(_ => new SendGridClient(options.ApiKey));
        services.AddScoped<IEmailSender, SendGridEmailSender>();
        return services;
    }
}

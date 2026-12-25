using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Infrastructure.Analytics;
using KaiNoteBook.Infrastructure.Demo;
using KaiNoteBook.Infrastructure.ExternalServices.Ai;
using KaiNoteBook.Infrastructure.ExternalServices.Documents;
using KaiNoteBook.Infrastructure.ExternalServices.Geo;
using KaiNoteBook.Infrastructure.ExternalServices.Payments;
using KaiNoteBook.Infrastructure.ExternalServices.Search;
using KaiNoteBook.Infrastructure.Scheduling;
using KaiNoteBook.Infrastructure.ExternalServices.Speech;
using KaiNoteBook.Infrastructure.ExternalServices.Storage;
using Amazon.S3;
using KaiNoteBook.Infrastructure.Events;
using KaiNoteBook.Infrastructure.Identity;
using KaiNoteBook.Infrastructure.Persistence;
using KaiNoteBook.Infrastructure.Settings;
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
            options.UseNpgsql(PostgresConnectionString.Normalize(configuration.GetConnectionString(AppSettings.ConnectionStrings.Default))));

        services.AddScoped<IUnitOfWork, UnitOfWork>();
        services.AddScoped<IDomainEventDispatcher, MediatRDomainEventDispatcher>();
        services.AddServiceSettings(configuration);
        services.AddExternalServices(configuration);
        services.AddFileStorage(configuration);
        services.AddSingleton<IDocumentTextReader, DocumentTextReader>();
        services.AddSingleton(Bind<PlanOptions>(configuration, AppSettings.Plans.Section));
        var scheduler = Bind<SchedulerOptions>(configuration, AppSettings.Scheduler.Section);
        scheduler.Validate();
        services.AddSingleton(scheduler);
        if (configuration.GetValue(AppSettings.Scheduler.Enabled, true)) services.AddHostedService<ScheduledTaskService>();
        var demo = Bind<DemoOptions>(configuration, AppSettings.Demo.Section);
        demo.Validate();
        services.AddSingleton(demo);
        services.AddHostedService<DemoAccountCleanupService>();
        services.AddSingleton<IAdminEmailPolicy, ConfiguredAdminEmailPolicy>();
        services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));
        services.AddScoped<IAiUsageStore, AiUsageStore>();
        services.AddScoped<IAdminReadStore, AdminReadStore>();
        services.AddScoped<IAdminAuditLog, AdminAuditLog>();
        services.AddVisitorAnalytics(configuration);
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();
        services.AddSingleton<IVoiceSessionTokenService, VoiceSessionTokenService>();
        services.AddSingleton<IRealtimeTicketService, RealtimeTicketService>();

        return services;
    }

    /// <summary>The settings in <paramref name="section"/>, or the defaults the options class declares for anything left out.</summary>
    private static T Bind<T>(IConfiguration configuration, string section) where T : class, new() =>
        configuration.GetSection(section).Get<T>() ?? new T();

    /// <summary>
    /// Where the outside services' keys and models come from: what an admin saved in the admin site, over the configuration. Saved
    /// secrets are encrypted with the master key (<c>Integrations:MasterKey</c>); without one, secrets can't be saved there and the
    /// keys in the configuration are used as before.
    /// </summary>
    private static IServiceCollection AddServiceSettings(this IServiceCollection services, IConfiguration configuration)
    {
        var masterKey = configuration[AppSettings.Integrations.MasterKey];
        ISecretProtector? protector = string.IsNullOrWhiteSpace(masterKey) ? null : AesGcmSecretProtector.FromBase64(masterKey);

        services.AddSingleton(provider => new ServiceSettings(
            provider.GetRequiredService<IConfiguration>(),
            provider.GetRequiredService<IServiceScopeFactory>(),
            protector,
            provider.GetRequiredService<TimeProvider>(),
            provider.GetRequiredService<Microsoft.Extensions.Logging.ILogger<ServiceSettings>>()));
        services.AddSingleton<IServiceSettings>(provider => provider.GetRequiredService<ServiceSettings>());
        services.AddHostedService<ServiceSettingsHost>();
        services.AddHostedService<Templates.BuiltInTemplateSeeder>();
        services.AddHostedService<Samples.SampleNotebookSeeder>();
        services.AddSingleton<IIntegrationProbe, ServiceProbe>();
        return services;
    }

    /// <summary>
    /// The outside services (AI, search, voice, email, payments, locations). Each is built from the current settings and built again
    /// when an admin changes one, so none needs the API restarted. A service without its key is replaced by a "not configured" one that
    /// says so, so the API runs with only a database and Google credentials.
    /// </summary>
    private static IServiceCollection AddExternalServices(this IServiceCollection services, IConfiguration configuration)
    {
        // Defaults an admin may override but not remove, so they must be in appsettings.json.
        foreach (var key in ExternalServiceFactories.RequiredInConfiguration)
        {
            if (string.IsNullOrWhiteSpace(configuration[key])) throw new InvalidOperationException($"Missing configuration: {key}");
        }

        // Clients are made here for each rebuild; the factory pools the connections behind them.
        foreach (var name in new[] { GeminiAiClient.HttpClientName, TavilyWebSearchService.HttpClientName, YouTubeVideoSearchService.HttpClientName, FishAudioSpeechToTextService.HttpClientName })
        {
            services.AddHttpClient(name);
        }

        services.AddHttpClient(IpInfoGeoLocator.ClientName, client => client.Timeout = TimeSpan.FromSeconds(3));
        services.AddHttpClient(ServiceProbe.ClientName, client => client.Timeout = TimeSpan.FromSeconds(15));

        services.AddReloadable(ExternalServiceFactories.Ai);
        services.AddReloadable(ExternalServiceFactories.WebSearch);
        services.AddReloadable(ExternalServiceFactories.VideoSearch);
        services.AddReloadable(ExternalServiceFactories.Speech);
        services.AddReloadable(ExternalServiceFactories.Payments);
        services.AddReloadable(ExternalServiceFactories.Geo);

        services.AddSingleton(provider =>
        {
            var settings = provider.GetRequiredService<IServiceSettings>();
            return new ReloadableValue<ISendGridClient?>(() => ExternalServiceFactories.SendGridClient(settings), () => settings.Version);
        });
        services.AddScoped(provider => ExternalServiceFactories.Email(
            provider,
            provider.GetRequiredService<IServiceSettings>(),
            configuration,
            provider.GetRequiredService<ReloadableValue<ISendGridClient?>>()));
        return services;
    }

    /// <summary>Registers <typeparamref name="T"/> as a singleton that follows the settings (see <see cref="ReloadableProxy{T}"/>).</summary>
    private static IServiceCollection AddReloadable<T>(this IServiceCollection services, Func<IServiceProvider, IServiceSettings, T> create) where T : class =>
        services.AddSingleton(provider =>
        {
            var settings = provider.GetRequiredService<IServiceSettings>();
            return ReloadableProxy<T>.Wrap(() => create(provider, settings), () => settings.Version);
        });

    /// <summary>
    /// Visitor counting: the store, the anonymous id (made with the JWT secret, so no new secret is needed) and a daily clean-up. The
    /// places come from IPinfo when its token is set (see <see cref="AddExternalServices"/>).
    /// </summary>
    private static IServiceCollection AddVisitorAnalytics(this IServiceCollection services, IConfiguration configuration)
    {
        var options = Bind<AnalyticsOptions>(configuration, AppSettings.Analytics.Section);
        options.Validate();
        services.AddSingleton(options);

        services.AddScoped<IVisitorStore, VisitorStore>();
        var secret = configuration[AppSettings.Jwt.Secret] ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Jwt.Secret}");
        services.AddSingleton<IVisitorHasher>(new HmacVisitorHasher(secret));
        services.AddHostedService<VisitorRetentionService>();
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
}

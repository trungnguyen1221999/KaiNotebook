using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Infrastructure.Analytics;
using KaiNoteBook.Infrastructure.ExternalServices.Ai;
using KaiNoteBook.Infrastructure.ExternalServices.Documents;
using KaiNoteBook.Infrastructure.ExternalServices.Emailing;
using KaiNoteBook.Infrastructure.ExternalServices.Geo;
using KaiNoteBook.Infrastructure.ExternalServices.Payments;
using KaiNoteBook.Infrastructure.ExternalServices.Search;
using KaiNoteBook.Infrastructure.Scheduling;
using KaiNoteBook.Infrastructure.ExternalServices.Speech;
using KaiNoteBook.Infrastructure.ExternalServices.Storage;
using System.Net.Http.Headers;
using Amazon.S3;
using KaiNoteBook.Infrastructure.Events;
using KaiNoteBook.Infrastructure.Identity;
using KaiNoteBook.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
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
        services.AddPayments(configuration);
        services.AddSingleton<IDocumentTextReader, DocumentTextReader>();
        services.AddSpeechToText(configuration);
        services.AddAi(configuration);
        services.AddSearch(configuration);
        services.AddSingleton(Bind<PlanOptions>(configuration, AppSettings.Plans.Section));
        var scheduler = Bind<SchedulerOptions>(configuration, AppSettings.Scheduler.Section);
        scheduler.Validate();
        services.AddSingleton(scheduler);
        if (configuration.GetValue(AppSettings.Scheduler.Enabled, true)) services.AddHostedService<ScheduledTaskService>();
        services.AddSingleton<IAdminEmailPolicy, ConfiguredAdminEmailPolicy>();
        services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));
        services.AddScoped<IAiUsageStore, AiUsageStore>();
        services.AddScoped<IAdminReadStore, AdminReadStore>();
        services.AddVisitorAnalytics(configuration);
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();
        services.AddSingleton<IVoiceSessionTokenService, VoiceSessionTokenService>();

        return services;
    }

    /// <summary>The settings in <paramref name="section"/>, or the defaults the options class declares for anything left out.</summary>
    private static T Bind<T>(IConfiguration configuration, string section) where T : class, new() =>
        configuration.GetSection(section).Get<T>() ?? new T();

    /// <summary>
    /// Visitor counting: the store, the anonymous id (made with the JWT secret, so no new secret is needed), a daily clean-up, and
    /// IPinfo for places when a token is set (otherwise visits are counted without a place).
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

        var token = configuration[AppSettings.Analytics.IpInfoToken];
        if (string.IsNullOrWhiteSpace(token))
        {
            services.AddSingleton<IGeoLocator, NotConfiguredGeoLocator>();
            return services;
        }

        services.AddHttpClient(IpInfoGeoLocator.ClientName, client => client.Timeout = TimeSpan.FromSeconds(3));
        services.AddSingleton<IGeoLocator>(provider => new IpInfoGeoLocator(
            provider.GetRequiredService<IHttpClientFactory>(), token.Trim(), provider.GetRequiredService<ILogger<IpInfoGeoLocator>>()));
        return services;
    }

    /// <summary>Stripe when a secret key and a price are configured; otherwise a gateway that reports payments aren't set up, so the API still starts.</summary>
    private static IServiceCollection AddPayments(this IServiceCollection services, IConfiguration configuration)
    {
        var secretKey = configuration[AppSettings.Stripe.SecretKey];
        var priceId = configuration[AppSettings.Stripe.PriceId];
        if (string.IsNullOrWhiteSpace(secretKey) || string.IsNullOrWhiteSpace(priceId))
        {
            services.AddSingleton<IPaymentGateway, NotConfiguredPaymentGateway>();
            return services;
        }

        var webhookSecret = configuration[AppSettings.Stripe.WebhookSecret];
        services.AddSingleton<IPaymentGateway>(new StripePaymentGateway(
            new StripeOptions(secretKey.Trim(), priceId.Trim(), string.IsNullOrWhiteSpace(webhookSecret) ? null : webhookSecret.Trim())));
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

    /// <summary>Gemini when an API key is configured; otherwise a client that reports AI isn't set up, so the API still starts.</summary>
    private static IServiceCollection AddAi(this IServiceCollection services, IConfiguration configuration)
    {
        var apiKey = configuration[AppSettings.Gemini.ApiKey];
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            services.AddSingleton<IAiClient, NotConfiguredAiClient>();
            return services;
        }

        string Setting(string key, string fallback) => configuration[key] is { } v && !string.IsNullOrWhiteSpace(v) ? v.Trim() : fallback;
        var options = new GeminiOptions(
            apiKey.Trim(),
            Setting(AppSettings.Gemini.BaseUrl, "https://generativelanguage.googleapis.com/v1beta/openai/").TrimEnd('/') + "/",
            Setting(AppSettings.Gemini.Model, "gemini-3.5-flash-lite"));

        services.AddSingleton(options);
        services.AddHttpClient(GeminiAiClient.HttpClientName, client =>
        {
            client.BaseAddress = new Uri(options.BaseUrl);
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", options.ApiKey);
            client.Timeout = TimeSpan.FromSeconds(120);
        });
        services.AddSingleton<IAiClient>(provider => new GeminiAiClient(
            provider.GetRequiredService<IHttpClientFactory>().CreateClient(GeminiAiClient.HttpClientName),
            options,
            provider.GetRequiredService<ILogger<GeminiAiClient>>()));
        return services;
    }

    /// <summary>Tavily web search and YouTube video search, each only when its key is configured; without a key the AI just isn't offered that search.</summary>
    private static IServiceCollection AddSearch(this IServiceCollection services, IConfiguration configuration)
    {
        var tavilyKey = configuration[AppSettings.Tavily.ApiKey];
        if (string.IsNullOrWhiteSpace(tavilyKey))
        {
            services.AddSingleton<IWebSearchService, NotConfiguredSearchService>();
        }
        else
        {
            services.AddHttpClient(TavilyWebSearchService.HttpClientName, client =>
            {
                client.BaseAddress = new Uri("https://api.tavily.com/");
                client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tavilyKey.Trim());
                client.Timeout = TimeSpan.FromSeconds(30);
            });
            services.AddSingleton<IWebSearchService>(provider => new TavilyWebSearchService(
                provider.GetRequiredService<IHttpClientFactory>().CreateClient(TavilyWebSearchService.HttpClientName),
                provider.GetRequiredService<ILogger<TavilyWebSearchService>>()));
        }

        var youTubeKey = configuration[AppSettings.YouTube.ApiKey];
        if (string.IsNullOrWhiteSpace(youTubeKey))
        {
            services.AddSingleton<IVideoSearchService, NotConfiguredSearchService>();
        }
        else
        {
            services.AddHttpClient(YouTubeVideoSearchService.HttpClientName, client =>
            {
                client.BaseAddress = new Uri("https://www.googleapis.com/");
                client.Timeout = TimeSpan.FromSeconds(30);
            });
            services.AddSingleton<IVideoSearchService>(provider => new YouTubeVideoSearchService(
                provider.GetRequiredService<IHttpClientFactory>().CreateClient(YouTubeVideoSearchService.HttpClientName),
                new YouTubeOptions(youTubeKey.Trim()),
                provider.GetRequiredService<ILogger<YouTubeVideoSearchService>>()));
        }

        return services;
    }

    /// <summary>Fish Audio when an API key is configured; otherwise a service that reports voice notes aren't set up, so the API still starts.</summary>
    private static IServiceCollection AddSpeechToText(this IServiceCollection services, IConfiguration configuration)
    {
        var apiKey = configuration[AppSettings.FishAudio.ApiKey];
        if (string.IsNullOrWhiteSpace(apiKey))
        {
            services.AddSingleton<ISpeechToTextService, NotConfiguredSpeechToTextService>();
            return services;
        }

        var model = configuration[AppSettings.FishAudio.Model];
        services.AddSingleton(new FishAudioOptions(apiKey.Trim(), string.IsNullOrWhiteSpace(model) ? "transcribe-2-pro" : model.Trim()));
        services.AddHttpClient(FishAudioSpeechToTextService.HttpClientName, (provider, client) =>
        {
            client.BaseAddress = new Uri("https://api.fish.audio/");
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", provider.GetRequiredService<FishAudioOptions>().ApiKey);
            client.Timeout = TimeSpan.FromSeconds(45);
        });
        services.AddSingleton<ISpeechToTextService>(provider => new FishAudioSpeechToTextService(
            provider.GetRequiredService<IHttpClientFactory>().CreateClient(FishAudioSpeechToTextService.HttpClientName),
            provider.GetRequiredService<FishAudioOptions>(),
            provider.GetRequiredService<ILogger<FishAudioSpeechToTextService>>()));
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

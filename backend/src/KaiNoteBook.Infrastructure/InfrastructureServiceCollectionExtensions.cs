using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure.ExternalServices.Ai;
using KaiNoteBook.Infrastructure.ExternalServices.Emailing;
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
        services.AddSpeechToText(configuration);
        services.AddAi(configuration);
        services.AddSingleton<IAdminEmailPolicy, ConfiguredAdminEmailPolicy>();
        services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));
        services.AddScoped<IJwtTokenGenerator, JwtTokenGenerator>();
        services.AddSingleton<IVoiceSessionTokenService, VoiceSessionTokenService>();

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

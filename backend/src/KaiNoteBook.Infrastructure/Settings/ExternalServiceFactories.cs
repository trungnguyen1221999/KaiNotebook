using System.Net.Http.Headers;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Infrastructure.ExternalServices.Ai;
using KaiNoteBook.Infrastructure.ExternalServices.Emailing;
using KaiNoteBook.Infrastructure.ExternalServices.Geo;
using KaiNoteBook.Infrastructure.ExternalServices.Payments;
using KaiNoteBook.Infrastructure.ExternalServices.Search;
using KaiNoteBook.Infrastructure.ExternalServices.Speech;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SendGrid;

namespace KaiNoteBook.Infrastructure.Settings;

/// <summary>
/// Builds each outside service from the settings as they are now. A service without its key is replaced by a "not configured" one that
/// says so, so the API runs with only a database and answers each feature with a clear message. Called again by
/// <see cref="ReloadableProxy{T}"/> whenever an admin changes a setting.
/// </summary>
internal static class ExternalServiceFactories
{
    /// <summary>
    /// Settings that must be in the configuration (appsettings.json has them): they are defaults that an admin may override but not
    /// remove. <see cref="InfrastructureServiceCollectionExtensions"/> checks they are there when the API starts.
    /// </summary>
    public static readonly string[] RequiredInConfiguration = [AppSettings.Gemini.BaseUrl, AppSettings.Gemini.Model, AppSettings.FishAudio.Model];

    private static string Required(IServiceSettings settings, string key) =>
        settings.Get(key) ?? throw new InvalidOperationException($"Missing configuration: {key}");
    private static HttpClient Client(IServiceProvider services, string name, string baseAddress, string? bearer, int timeoutSeconds)
    {
        var client = services.GetRequiredService<IHttpClientFactory>().CreateClient(name);
        client.BaseAddress = new Uri(baseAddress);
        if (bearer is not null) client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        client.Timeout = TimeSpan.FromSeconds(timeoutSeconds);
        return client;
    }

    public static IAiClient Ai(IServiceProvider services, IServiceSettings settings)
    {
        var key = settings.Get(AppSettings.Gemini.ApiKey);
        if (key is null) return ActivatorUtilities.CreateInstance<NotConfiguredAiClient>(services);

        var baseUrl = Required(settings, AppSettings.Gemini.BaseUrl).TrimEnd('/') + "/";
        var options = new GeminiOptions(key, baseUrl, Required(settings, AppSettings.Gemini.Model));
        return new GeminiAiClient(Client(services, GeminiAiClient.HttpClientName, baseUrl, key, 120), options, services.GetRequiredService<ILogger<GeminiAiClient>>());
    }

    public static IWebSearchService WebSearch(IServiceProvider services, IServiceSettings settings)
    {
        var key = settings.Get(AppSettings.Tavily.ApiKey);
        if (key is null) return ActivatorUtilities.CreateInstance<NotConfiguredSearchService>(services);

        return new TavilyWebSearchService(Client(services, TavilyWebSearchService.HttpClientName, "https://api.tavily.com/", key, 30), services.GetRequiredService<ILogger<TavilyWebSearchService>>());
    }

    public static IVideoSearchService VideoSearch(IServiceProvider services, IServiceSettings settings)
    {
        var key = settings.Get(AppSettings.YouTube.ApiKey);
        if (key is null) return ActivatorUtilities.CreateInstance<NotConfiguredSearchService>(services);

        return new YouTubeVideoSearchService(
            Client(services, YouTubeVideoSearchService.HttpClientName, "https://www.googleapis.com/", null, 30),
            new YouTubeOptions(key),
            services.GetRequiredService<ILogger<YouTubeVideoSearchService>>());
    }

    public static ISpeechToTextService Speech(IServiceProvider services, IServiceSettings settings)
    {
        var key = settings.Get(AppSettings.FishAudio.ApiKey);
        if (key is null) return ActivatorUtilities.CreateInstance<NotConfiguredSpeechToTextService>(services);

        var options = new FishAudioOptions(key, Required(settings, AppSettings.FishAudio.Model));
        return new FishAudioSpeechToTextService(
            Client(services, FishAudioSpeechToTextService.HttpClientName, "https://api.fish.audio/", key, 45),
            options,
            services.GetRequiredService<ILogger<FishAudioSpeechToTextService>>());
    }

    /// <summary>Stripe needs both its secret key and the paid plan's price; the webhook secret is optional (without it notifications are refused).</summary>
    public static IPaymentGateway Payments(IServiceProvider services, IServiceSettings settings)
    {
        var secretKey = settings.Get(AppSettings.Stripe.SecretKey);
        var priceId = settings.Get(AppSettings.Stripe.PriceId);
        if (secretKey is null || priceId is null) return ActivatorUtilities.CreateInstance<NotConfiguredPaymentGateway>(services);

        return new StripePaymentGateway(new StripeOptions(secretKey, priceId, settings.Get(AppSettings.Stripe.WebhookSecret)));
    }

    public static IGeoLocator Geo(IServiceProvider services, IServiceSettings settings)
    {
        var token = settings.Get(AppSettings.Analytics.IpInfoToken);
        if (token is null) return new NotConfiguredGeoLocator();

        return new IpInfoGeoLocator(services.GetRequiredService<IHttpClientFactory>(), token, services.GetRequiredService<ILogger<IpInfoGeoLocator>>());
    }

    /// <summary>The SendGrid client, which holds the key; it is shared and made again only when the key changes. Null without a key.</summary>
    public static ISendGridClient? SendGridClient(IServiceSettings settings) =>
        settings.Get(AppSettings.SendGrid.ApiKey) is { } key ? new SendGridClient(key) : null;

    /// <summary>
    /// SendGrid when the key and the sender address are set; otherwise a sender that only logs, so local development needs no provider.
    /// Made for each request, so it always has the current settings.
    /// </summary>
    public static IEmailSender Email(IServiceProvider services, IServiceSettings settings, IConfiguration configuration, ReloadableValue<ISendGridClient?> client)
    {
        var from = settings.Get(AppSettings.SendGrid.FromEmail);
        var sendGrid = client.Value;
        if (sendGrid is null || from is null) return ActivatorUtilities.CreateInstance<NoOpEmailSender>(services);

        var origin = (configuration[AppSettings.Frontend.Origin] ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Frontend.Origin}")).TrimEnd('/');
        var options = new SendGridOptions(settings.Get(AppSettings.SendGrid.ApiKey)!, from, settings.Get(AppSettings.SendGrid.FromName) ?? "Kai NoteBook", origin);
        return new SendGridEmailSender(sendGrid, options);
    }
}

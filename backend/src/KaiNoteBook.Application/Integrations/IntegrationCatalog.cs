namespace KaiNoteBook.Application.Integrations;

/// <summary>One setting of an outside service that an admin may change: its configuration key, what to call it and how to treat it.</summary>
/// <param name="Secret">A key or token: stored encrypted, shown only as its last characters, never sent back whole.</param>
/// <param name="Required">The service is not set up without it.</param>
/// <param name="Prefix">What a valid value starts with (Stripe keys do), to catch a pasted wrong key early.</param>
public sealed record IntegrationField(string Key, string Label, bool Secret, bool Required, string? Prefix = null);

/// <summary>An outside service the backend uses, with the settings an admin may change from the admin site.</summary>
public sealed record IntegrationService(string Id, string Name, string Description, IReadOnlyList<IntegrationField> Fields);

/// <summary>
/// The fixed list of services and the settings an admin may change: keys and models only. Adding a service that is not here needs code
/// (an adapter), so it is not something the admin site can do. The keys are the configuration keys the services read (see <c>AppSettings</c>).
/// What is not here is not editable from the admin site: the database connection, <c>Jwt:Secret</c>, Google sign-in and the master key.
/// </summary>
public static class IntegrationCatalog
{
    public static readonly IReadOnlyList<IntegrationService> Services =
    [
        new("gemini", "Gemini (AI)", "The AI model behind the notebook assistant, Explain and scheduled tasks.",
        [
            new("Gemini:ApiKey", "API key", Secret: true, Required: true),
            new("Gemini:Model", "Model", Secret: false, Required: false),
        ]),
        new("tavily", "Tavily (web search)", "Web search for the AI.",
        [
            new("Tavily:ApiKey", "API key", Secret: true, Required: true),
        ]),
        new("youtube", "YouTube Data API (video search)", "Video search for the AI.",
        [
            new("YouTube:ApiKey", "API key", Secret: true, Required: true),
        ]),
        new("fish-audio", "Fish Audio (speech to text)", "Voice notes.",
        [
            new("FishAudio:ApiKey", "API key", Secret: true, Required: true),
            new("FishAudio:Model", "Model", Secret: false, Required: false),
        ]),
        new("sendgrid", "SendGrid (email)", "Invite and task result emails.",
        [
            new("SendGrid:ApiKey", "API key", Secret: true, Required: true),
            new("SendGrid:FromEmail", "Sender address", Secret: false, Required: true),
            new("SendGrid:FromName", "Sender name", Secret: false, Required: false),
        ]),
        new("stripe", "Stripe (payments)", "Pro subscriptions.",
        [
            new("Stripe:SecretKey", "Secret key", Secret: true, Required: true, Prefix: "sk_"),
            new("Stripe:PriceId", "Price id", Secret: false, Required: true, Prefix: "price_"),
            new("Stripe:WebhookSecret", "Webhook signing secret", Secret: true, Required: false, Prefix: "whsec_"),
        ]),
        new("ipinfo", "IPinfo (visitor locations)", "The country and city of a visit, for the Live View.",
        [
            new("Analytics:IpInfoToken", "Token", Secret: true, Required: true),
        ]),
    ];

    public static IntegrationService? Find(string? id) => Services.FirstOrDefault(s => s.Id == id);

    /// <summary>The field with this configuration key, or null if it is not one an admin may change.</summary>
    public static IntegrationField? FieldFor(string key) => Services.SelectMany(s => s.Fields).FirstOrDefault(f => f.Key == key);
}

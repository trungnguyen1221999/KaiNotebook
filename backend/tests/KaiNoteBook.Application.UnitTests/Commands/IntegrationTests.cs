using KaiNoteBook.Application.Commands.Integrations;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Integrations;
using KaiNoteBook.Application.Queries.Admin;

namespace KaiNoteBook.Application.UnitTests.Commands;

public class IntegrationTests
{
    private static readonly Guid Admin = Guid.NewGuid();

    private sealed class FakeSettings : IServiceSettings
    {
        private readonly Dictionary<string, string> _database = [];
        public Dictionary<string, string> Configuration { get; } = [];
        public bool CanStoreSecrets { get; init; } = true;
        public int Version { get; private set; }
        public int Writes { get; private set; }
        public Dictionary<string, string> Saved => _database;

        public string? Get(string key) => string.IsNullOrWhiteSpace(_database.GetValueOrDefault(key) ?? Configuration.GetValueOrDefault(key)) ? null : (_database.GetValueOrDefault(key) ?? Configuration.GetValueOrDefault(key))!.Trim();

        public SettingSource SourceOf(string key) => _database.ContainsKey(key) ? SettingSource.Database : Configuration.ContainsKey(key) ? SettingSource.Configuration : SettingSource.Unset;

        public Task SetAsync(IReadOnlyList<SettingChange> changes, CancellationToken cancellationToken = default)
        {
            Writes++;
            foreach (var change in changes)
            {
                if (change.Value is null) _database.Remove(change.Key);
                else _database[change.Key] = change.Value;
            }

            Version++;
            return Task.CompletedTask;
        }

        public Task ReloadAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class FakeAudit : IAdminAuditLog
    {
        public List<(Guid Actor, string Action, string Target, string? Detail)> Entries { get; } = [];

        public Task RecordAsync(Guid actorId, string action, string target, string? detail, CancellationToken cancellationToken = default)
        {
            Entries.Add((actorId, action, target, detail));
            return Task.CompletedTask;
        }

        public Task<IReadOnlyList<AuditEntryDto>> ListRecentAsync(string actionPrefix, int take, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyList<AuditEntryDto>>([.. Entries.Select(e => new AuditEntryDto(DateTimeOffset.UnixEpoch, "admin@example.com", e.Action, e.Target, e.Detail))]);
    }

    private static UpdateIntegrationCommandHandler Handler(FakeSettings settings, FakeAudit audit) => new(settings, audit);

    private static UpdateIntegrationCommand Update(string service, params (string Key, string? Value)[] values) =>
        new(Admin, service, values.ToDictionary(v => v.Key, v => v.Value));

    [Fact]
    public void Every_setting_has_a_unique_key_and_every_service_a_unique_id()
    {
        var keys = IntegrationCatalog.Services.SelectMany(s => s.Fields.Select(f => f.Key)).ToList();

        Assert.Equal(keys.Count, keys.Distinct().Count());
        Assert.Equal(IntegrationCatalog.Services.Count, IntegrationCatalog.Services.Select(s => s.Id).Distinct().Count());
        // A key or token is always a secret, and a model or sender name never is.
        Assert.All(IntegrationCatalog.Services.SelectMany(s => s.Fields), f =>
            Assert.Equal(f.Key.EndsWith("ApiKey") || f.Key.EndsWith("SecretKey") || f.Key.EndsWith("Token") || f.Key.EndsWith("WebhookSecret"), f.Secret));
    }

    [Theory]
    [InlineData("AIzaSyD-1234567890abcd", "••••abcd")]
    [InlineData("shortkey", "••••")]
    [InlineData("exactly12chr", "••••2chr")]
    public void A_secret_is_shown_as_its_last_four_characters_behind_dots_and_a_short_one_as_dots_only(string secret, string expected) =>
        Assert.Equal(expected, IntegrationRules.Mask(secret));

    [Fact]
    public async Task Saving_a_key_stores_it_hides_it_in_the_answer_and_records_who_set_which_setting_but_not_the_value()
    {
        var settings = new FakeSettings();
        var audit = new FakeAudit();

        var result = await Handler(settings, audit).Handle(Update("tavily", ("Tavily:ApiKey", "  tvly-1234567890abcdef  ")), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("tvly-1234567890abcdef", settings.Saved["Tavily:ApiKey"]);
        var field = Assert.Single(result.Value.Fields);
        Assert.Equal("••••cdef", field.Value);
        Assert.Equal(SettingSource.Database, field.Source);
        Assert.True(result.Value.Configured);
        var entry = Assert.Single(audit.Entries);
        Assert.Equal((Admin, UpdateIntegrationCommandHandler.AuditAction, "Tavily:ApiKey", (string?)"set"), entry);
        Assert.DoesNotContain("tvly", string.Join("|", audit.Entries.Select(e => $"{e.Target}{e.Detail}")));
    }

    [Fact]
    public async Task An_empty_value_removes_the_admins_value_so_the_configuration_applies_again_and_a_missing_one_is_left_alone()
    {
        var settings = new FakeSettings();
        settings.Configuration["Gemini:Model"] = "from-config";
        settings.Saved["Gemini:Model"] = "from-admin";
        settings.Saved["Gemini:ApiKey"] = "AIzaSyD-1234567890abcd";
        var audit = new FakeAudit();

        var result = await Handler(settings, audit).Handle(Update("gemini", ("Gemini:Model", ""), ("Gemini:ApiKey", null)), CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.False(settings.Saved.ContainsKey("Gemini:Model"));
        Assert.Equal("AIzaSyD-1234567890abcd", settings.Saved["Gemini:ApiKey"]);
        var model = result.Value.Fields.Single(f => f.Key == "Gemini:Model");
        Assert.Equal(SettingSource.Configuration, model.Source);
        Assert.Equal("from-config", model.Value);
        Assert.Equal("reset", Assert.Single(audit.Entries).Detail);
    }

    [Fact]
    public async Task A_bad_value_changes_nothing_even_when_another_field_in_the_same_request_was_fine()
    {
        var settings = new FakeSettings();
        var audit = new FakeAudit();

        var result = await Handler(settings, audit).Handle(Update("stripe", ("Stripe:PriceId", "price_123"), ("Stripe:SecretKey", "pk_test_wrongkind")), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(IntegrationErrors.WrongPrefix("Secret key", "sk_"), result.Error);
        Assert.Equal(0, settings.Writes);
        Assert.Empty(audit.Entries);
    }

    [Theory]
    [InlineData("gemini", "Gemini:Model", "gemini$flash", IntegrationErrors.InvalidModel)]
    [InlineData("gemini", "Gemini:Model", "gemini 3 flash", IntegrationErrors.InvalidCharacters)]
    [InlineData("gemini", "Gemini:Model", "gemini-3.5-flash-lite", null)]
    [InlineData("sendgrid", "SendGrid:FromEmail", "not-an-address", IntegrationErrors.InvalidEmail)]
    [InlineData("sendgrid", "SendGrid:FromEmail", "noreply@example.com", null)]
    [InlineData("sendgrid", "SendGrid:FromName", "Kai NoteBook", null)]
    [InlineData("tavily", "Tavily:ApiKey", "tvly key with spaces", IntegrationErrors.InvalidCharacters)]
    [InlineData("tavily", "Tavily:ApiKey", "tvly-line\nbreak", IntegrationErrors.InvalidCharacters)]
    public async Task Values_are_checked_for_what_the_setting_is(string service, string key, string value, string? expectedError)
    {
        var result = await Handler(new FakeSettings(), new FakeAudit()).Handle(Update(service, (key, value)), CancellationToken.None);

        Assert.Equal(expectedError, result.Error);
    }

    [Fact]
    public async Task A_value_that_is_too_long_is_refused()
    {
        var result = await Handler(new FakeSettings(), new FakeAudit()).Handle(Update("tavily", ("Tavily:ApiKey", new string('a', IntegrationRules.MaxValueLength + 1))), CancellationToken.None);

        Assert.Equal(IntegrationErrors.TooLong, result.Error);
    }

    [Fact]
    public async Task Only_the_services_own_settings_can_be_changed_and_only_services_in_the_list_exist()
    {
        var handler = Handler(new FakeSettings(), new FakeAudit());

        Assert.Equal(IntegrationErrors.UnknownService, (await handler.Handle(Update("openai", ("OpenAi:ApiKey", "x")), CancellationToken.None)).Error);
        Assert.Equal(IntegrationErrors.UnknownSetting, (await handler.Handle(Update("tavily", ("Jwt:Secret", "x")), CancellationToken.None)).Error);
        Assert.Equal(IntegrationErrors.UnknownSetting, (await handler.Handle(Update("tavily", ("YouTube:ApiKey", "x")), CancellationToken.None)).Error);
    }

    [Fact]
    public async Task Secrets_are_refused_without_a_master_key_but_a_model_can_still_be_changed()
    {
        var settings = new FakeSettings { CanStoreSecrets = false };
        var handler = Handler(settings, new FakeAudit());

        var secret = await handler.Handle(Update("gemini", ("Gemini:ApiKey", "AIzaSyD-1234567890abcd")), CancellationToken.None);
        var model = await handler.Handle(Update("gemini", ("Gemini:Model", "gemini-3.5-pro")), CancellationToken.None);

        Assert.Equal(IntegrationErrors.NoMasterKey, secret.Error);
        Assert.True(model.IsSuccess);
        Assert.Equal("gemini-3.5-pro", settings.Saved["Gemini:Model"]);
    }

    [Fact]
    public async Task A_service_is_configured_only_when_every_required_setting_has_a_value()
    {
        var settings = new FakeSettings();
        var handler = Handler(settings, new FakeAudit());

        var onlyKey = await handler.Handle(Update("sendgrid", ("SendGrid:ApiKey", "SG.1234567890abcdef")), CancellationToken.None);
        var withSender = await handler.Handle(Update("sendgrid", ("SendGrid:FromEmail", "noreply@example.com")), CancellationToken.None);

        Assert.False(onlyKey.Value.Configured);
        Assert.True(withSender.Value.Configured);
    }

    [Fact]
    public async Task The_list_shows_every_service_masked_with_the_recent_changes_and_whether_secrets_can_be_saved()
    {
        var settings = new FakeSettings { CanStoreSecrets = false };
        settings.Configuration["YouTube:ApiKey"] = "AIzaSyD-1234567890abcd";
        var audit = new FakeAudit();
        await audit.RecordAsync(Admin, UpdateIntegrationCommandHandler.AuditAction, "Gemini:Model", "set");

        var list = await new GetIntegrationsQueryHandler(settings, audit).Handle(new GetIntegrationsQuery(), CancellationToken.None);

        Assert.False(list.CanStoreSecrets);
        Assert.Equal(IntegrationCatalog.Services.Count, list.Services.Count);
        var youtube = list.Services.Single(s => s.Id == "youtube");
        Assert.True(youtube.Configured);
        Assert.Equal("••••abcd", youtube.Fields.Single().Value);
        Assert.DoesNotContain(list.Services.SelectMany(s => s.Fields).Where(f => f.Secret), f => f.Value is not null && f.Value.Length > 8);
        Assert.Equal("Gemini:Model", Assert.Single(list.RecentChanges).Target);
    }
}

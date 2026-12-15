using System.Security.Cryptography;
using KaiNoteBook.Application.Integrations;
using KaiNoteBook.Infrastructure;
using KaiNoteBook.Infrastructure.Settings;

namespace KaiNoteBook.Application.UnitTests.Infrastructure;

public class SettingsTests
{
    private static AesGcmSecretProtector NewProtector() => AesGcmSecretProtector.FromBase64(AesGcmSecretProtector.GenerateKey());

    [Fact]
    public void A_secret_comes_back_the_same_after_encryption_and_is_not_readable_while_stored()
    {
        var protector = NewProtector();

        var stored = protector.Protect("sk_test_abcdef123456", "Stripe:SecretKey");

        Assert.DoesNotContain("sk_test", stored);
        Assert.Equal("sk_test_abcdef123456", protector.Unprotect(stored, "Stripe:SecretKey"));
    }

    [Fact]
    public void The_same_secret_is_stored_differently_each_time()
    {
        var protector = NewProtector();

        Assert.NotEqual(protector.Protect("same", "Tavily:ApiKey"), protector.Protect("same", "Tavily:ApiKey"));
    }

    [Fact]
    public void A_value_copied_to_another_setting_or_read_with_another_master_key_or_altered_is_refused()
    {
        var protector = NewProtector();
        var stored = protector.Protect("secret-value", "Tavily:ApiKey");
        var bytes = Convert.FromBase64String(stored);
        bytes[^1] ^= 0xFF;

        Assert.ThrowsAny<CryptographicException>(() => protector.Unprotect(stored, "YouTube:ApiKey"));
        Assert.ThrowsAny<CryptographicException>(() => NewProtector().Unprotect(stored, "Tavily:ApiKey"));
        Assert.ThrowsAny<CryptographicException>(() => protector.Unprotect(Convert.ToBase64String(bytes), "Tavily:ApiKey"));
        Assert.ThrowsAny<CryptographicException>(() => protector.Unprotect("not base64!", "Tavily:ApiKey"));
        Assert.ThrowsAny<CryptographicException>(() => protector.Unprotect("AAAA", "Tavily:ApiKey"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("not base64!")]
    [InlineData("c2hvcnQ=")]
    public void A_master_key_that_is_not_32_bytes_of_base64_stops_the_app_with_a_clear_message(string key)
    {
        var error = Assert.Throws<InvalidOperationException>(() => AesGcmSecretProtector.FromBase64(key));

        Assert.Contains("Integrations:MasterKey", error.Message);
    }

    public interface IGreeter
    {
        string Name { get; }

        Task<string> HelloAsync(string who);

        void Fail();
    }

    private sealed class Greeter(string name) : IGreeter
    {
        public string Name => name;

        public Task<string> HelloAsync(string who) => Task.FromResult($"{name} greets {who}");

        public void Fail() => throw new InvalidOperationException("boom from " + name);
    }

    [Fact]
    public async Task A_reloading_service_follows_the_settings_and_is_made_again_only_when_they_change()
    {
        var version = 1;
        var made = 0;
        var greeter = ReloadableProxy<IGreeter>.Wrap(() => new Greeter($"v{version}-{++made}"), () => version);

        Assert.Equal("v1-1", greeter.Name);
        Assert.Equal("v1-1 greets Ann", await greeter.HelloAsync("Ann"));
        Assert.Equal(1, made);

        version = 2;

        Assert.Equal("v2-2", greeter.Name);
        Assert.Equal("v2-2 greets Bob", await greeter.HelloAsync("Bob"));
        Assert.Equal(2, made);
    }

    [Fact]
    public void A_reloading_service_passes_on_what_the_real_one_throws_not_a_wrapper()
    {
        var greeter = ReloadableProxy<IGreeter>.Wrap(() => new Greeter("x"), () => 1);

        var error = Assert.Throws<InvalidOperationException>(greeter.Fail);

        Assert.Equal("boom from x", error.Message);
    }

    [Fact]
    public async Task Many_callers_at_once_make_the_service_only_once()
    {
        var made = 0;
        var value = new ReloadableValue<IGreeter>(() =>
        {
            Interlocked.Increment(ref made);
            Thread.Sleep(20);
            return new Greeter("shared");
        }, () => 7);

        var instances = await Task.WhenAll(Enumerable.Range(0, 16).Select(_ => Task.Run(() => value.Value)));

        Assert.Equal(1, made);
        Assert.Single(instances.Distinct());
    }

    [Fact]
    public void The_catalogs_keys_are_the_configuration_keys_the_services_actually_read()
    {
        string[] read =
        [
            AppSettings.Gemini.ApiKey, AppSettings.Gemini.Model,
            AppSettings.Tavily.ApiKey, AppSettings.YouTube.ApiKey,
            AppSettings.FishAudio.ApiKey, AppSettings.FishAudio.Model,
            AppSettings.SendGrid.ApiKey, AppSettings.SendGrid.FromEmail, AppSettings.SendGrid.FromName,
            AppSettings.Stripe.SecretKey, AppSettings.Stripe.PriceId, AppSettings.Stripe.WebhookSecret,
            AppSettings.Analytics.IpInfoToken,
        ];

        Assert.Equal(read.Order(), IntegrationCatalog.Services.SelectMany(s => s.Fields.Select(f => f.Key)).Order());
    }
}

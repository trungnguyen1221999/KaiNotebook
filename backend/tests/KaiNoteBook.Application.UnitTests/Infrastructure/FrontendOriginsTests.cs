using KaiNoteBook.Infrastructure.Identity;
using Microsoft.Extensions.Configuration;

namespace KaiNoteBook.Application.UnitTests.Infrastructure;

public class FrontendOriginsTests
{
    private static FrontendOrigins Origins(string? origin, string? callback = "https://site.netlify.app/auth/callback", params string[] allowed)
    {
        var values = new Dictionary<string, string?>
        {
            ["Frontend:Origin"] = origin,
            ["Frontend:CallbackUrl"] = callback,
        };
        for (var i = 0; i < allowed.Length; i++) values[$"Frontend:AllowedOrigins:{i}"] = allowed[i];
        return FrontendOrigins.From(new ConfigurationBuilder().AddInMemoryCollection(values).Build());
    }

    [Fact]
    public void The_main_origin_and_the_listed_ones_are_all_allowed_and_nothing_else()
    {
        var origins = Origins("https://site.netlify.app/", allowed: ["http://localhost:3000", "http://localhost:3000/", "not a url"]);

        Assert.Equal("https://site.netlify.app", origins.Primary);
        Assert.Equal(["http://localhost:3000", "https://site.netlify.app"], origins.All.Order());
        Assert.Equal("http://localhost:3000", origins.Match("http://LOCALHOST:3000/some/path"));
        Assert.Null(origins.Match("https://evil.example.com"));
        Assert.Null(origins.Match("http://localhost:3001"));
        Assert.Null(origins.Match(null));
    }

    [Fact]
    public void A_sign_in_returns_to_the_site_it_started_from_on_the_same_callback_path()
    {
        var origins = Origins("https://site.netlify.app", "https://site.netlify.app/auth/callback", "http://localhost:3000");

        Assert.Equal("http://localhost:3000/auth/callback", origins.CallbackUrl("http://localhost:3000"));
        Assert.Equal("https://site.netlify.app/auth/callback", origins.CallbackUrl(origins.Primary));
    }

    [Fact]
    public void Without_a_main_origin_the_app_refuses_to_start()
    {
        var ex = Assert.Throws<InvalidOperationException>(() => Origins(null));
        Assert.Contains("Frontend:Origin", ex.Message);
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("ftp://files.example.com")]
    [InlineData("")]
    public void Only_web_addresses_count_as_origins(string value) => Assert.Null(FrontendOrigins.Normalize(value));
}

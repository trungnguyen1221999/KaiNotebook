using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Queries.Ai;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class ExplainSelectionTests
{
    private const string Image = "data:image/png;base64,AAAA";

    private static readonly User Me = TestEntitlements.GoogleUser();

    private static ExplainSelectionQuery Query(string text = "E = mc²", string[]? images = null, ExplainDocument[]? documents = null, Guid? userId = null) =>
        new(userId ?? Me.Id, text, images ?? [], documents ?? []);

    private static ExplainSelectionQueryHandler Handler(FakeAiClient ai, FakeAiUsageStore? usage = null) => new(ai, TestEntitlements.For(Me, usage: usage));

    [Fact]
    public async Task The_selection_is_sent_to_the_fast_model_and_the_reply_comes_back_as_plain_text()
    {
        var ai = new FakeAiClient { Reply = Result.Success("**Energy** equals [mass](https://x.test) times `c`². ") };

        var result = await Handler(ai).Handle(Query(images: [Image], documents: [new("notes \"1\".pdf", "Physics")]), CancellationToken.None);

        Assert.Equal("Energy equals mass times c².", result.Value.Text);
        Assert.Contains("<selection>\nE = mc²\n(1 image of the selection attached.)\n</selection>", ai.LastRequest!.UserText);
        Assert.Contains("<document name=\"notes '1'.pdf\">\nPhysics\n</document>", ai.LastRequest.UserText);
        Assert.Equal([Image], ai.LastRequest.ImageDataUrls);
    }

    [Fact]
    public async Task A_long_reply_is_cut_to_a_note()
    {
        var ai = new FakeAiClient { Reply = Result.Success(new string('a', 900)) };

        var result = await Handler(ai).Handle(Query(), CancellationToken.None);

        Assert.Equal(600, result.Value.Text.Length);
    }

    [Fact]
    public async Task Oversized_or_non_image_input_is_refused_before_the_model_is_called()
    {
        var ai = new FakeAiClient();
        var usage = new FakeAiUsageStore();
        var handler = Handler(ai, usage);

        var tooLong = await handler.Handle(Query(new string('x', ExplainSelectionQueryHandler.MaxSelectionChars + 1)), CancellationToken.None);
        var notAnImage = await handler.Handle(Query(images: ["data:text/html;base64,AAAA"]), CancellationToken.None);
        var tooManyDocuments = await handler.Handle(Query(documents: [.. Enumerable.Repeat(new ExplainDocument("a", "b"), 4)]), CancellationToken.None);

        Assert.All([tooLong, notAnImage, tooManyDocuments], r => Assert.Equal(AiErrors.SelectionInvalid, r.Error));
        Assert.Null(ai.LastRequest);
        Assert.Equal(0, usage.TotalUsed);
    }

    [Fact]
    public async Task An_unconfigured_provider_or_an_empty_reply_is_reported()
    {
        var off = await Handler(new FakeAiClient { IsConfigured = false }).Handle(Query(), CancellationToken.None);
        var empty = await Handler(new FakeAiClient { Reply = Result.Success("  ") }).Handle(Query(), CancellationToken.None);
        var busy = await Handler(new FakeAiClient { Reply = Result.Failure<string>(AiErrors.Busy) }).Handle(Query(), CancellationToken.None);

        Assert.Equal(AiErrors.NotConfigured, off.Error);
        Assert.Equal(AiErrors.NothingReturned, empty.Error);
        Assert.Equal(AiErrors.Busy, busy.Error);
    }

    [Fact]
    public async Task An_explain_uses_one_AI_use_and_gives_it_back_when_nothing_came_back()
    {
        var usage = new FakeAiUsageStore();

        await Handler(new FakeAiClient(), usage).Handle(Query(), CancellationToken.None);
        Assert.Equal(1, usage.TotalUsed);

        await Handler(new FakeAiClient { Reply = Result.Failure<string>(AiErrors.Busy) }, usage).Handle(Query(), CancellationToken.None);
        await Handler(new FakeAiClient { Reply = Result.Success(" ") }, usage).Handle(Query(), CancellationToken.None);
        Assert.Equal(1, usage.TotalUsed);
    }

    [Fact]
    public async Task A_guest_must_sign_in_with_Google_and_a_free_user_stops_at_the_limit()
    {
        var ai = new FakeAiClient();
        var guest = User.CreateGuest();
        var asGuest = await new ExplainSelectionQueryHandler(ai, TestEntitlements.For(guest)).Handle(Query(userId: guest.Id), CancellationToken.None);

        var usage = new FakeAiUsageStore();
        var handler = Handler(ai, usage);
        for (var i = 0; i < new Application.Billing.PlanOptions().Free.AiUsesPerMonth!.Value; i++) Assert.True((await handler.Handle(Query(), CancellationToken.None)).IsSuccess);
        var over = await handler.Handle(Query(), CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.GoogleRequired, asGuest.Error);
        Assert.Equal(BillingApplicationErrors.AiLimitReached, over.Error);
    }

    [Fact]
    public async Task An_admin_has_unlimited_AI()
    {
        var admin = TestEntitlements.GoogleUser("admin@example.com");
        admin.PromoteToAdmin();
        var usage = new FakeAiUsageStore();
        var handler = new ExplainSelectionQueryHandler(new FakeAiClient(), TestEntitlements.For(admin, usage: usage));

        for (var i = 0; i < 25; i++) Assert.True((await handler.Handle(Query(userId: admin.Id), CancellationToken.None)).IsSuccess);

        Assert.Equal(0, usage.TotalUsed);
    }
}

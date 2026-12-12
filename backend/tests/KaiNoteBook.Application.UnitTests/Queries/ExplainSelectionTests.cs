using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Queries.Ai;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class ExplainSelectionTests
{
    private const string Image = "data:image/png;base64,AAAA";

    private static ExplainSelectionQuery Query(string text = "E = mc²", string[]? images = null, ExplainDocument[]? documents = null) =>
        new(text, images ?? [], documents ?? []);

    [Fact]
    public async Task The_selection_is_sent_to_the_fast_model_and_the_reply_comes_back_as_plain_text()
    {
        var ai = new FakeAiClient { Reply = Result.Success("**Energy** equals [mass](https://x.test) times `c`². ") };

        var result = await new ExplainSelectionQueryHandler(ai).Handle(Query(images: [Image], documents: [new("notes \"1\".pdf", "Physics")]), CancellationToken.None);

        Assert.Equal("Energy equals mass times c².", result.Value.Text);
        Assert.Contains("<selection>\nE = mc²\n(1 image of the selection attached.)\n</selection>", ai.LastRequest!.UserText);
        Assert.Contains("<document name=\"notes '1'.pdf\">\nPhysics\n</document>", ai.LastRequest.UserText);
        Assert.Equal([Image], ai.LastRequest.ImageDataUrls);
    }

    [Fact]
    public async Task A_long_reply_is_cut_to_a_note()
    {
        var ai = new FakeAiClient { Reply = Result.Success(new string('a', 900)) };

        var result = await new ExplainSelectionQueryHandler(ai).Handle(Query(), CancellationToken.None);

        Assert.Equal(600, result.Value.Text.Length);
    }

    [Fact]
    public async Task Oversized_or_non_image_input_is_refused_before_the_model_is_called()
    {
        var ai = new FakeAiClient();
        var handler = new ExplainSelectionQueryHandler(ai);

        var tooLong = await handler.Handle(Query(new string('x', ExplainSelectionQueryHandler.MaxSelectionChars + 1)), CancellationToken.None);
        var notAnImage = await handler.Handle(Query(images: ["data:text/html;base64,AAAA"]), CancellationToken.None);
        var tooManyDocuments = await handler.Handle(Query(documents: [.. Enumerable.Repeat(new ExplainDocument("a", "b"), 4)]), CancellationToken.None);

        Assert.All([tooLong, notAnImage, tooManyDocuments], r => Assert.Equal(AiErrors.SelectionInvalid, r.Error));
        Assert.Null(ai.LastRequest);
    }

    [Fact]
    public async Task An_unconfigured_provider_or_an_empty_reply_is_reported()
    {
        var off = await new ExplainSelectionQueryHandler(new FakeAiClient { IsConfigured = false }).Handle(Query(), CancellationToken.None);
        var empty = await new ExplainSelectionQueryHandler(new FakeAiClient { Reply = Result.Success("  ") }).Handle(Query(), CancellationToken.None);
        var busy = await new ExplainSelectionQueryHandler(new FakeAiClient { Reply = Result.Failure<string>(AiErrors.Busy) }).Handle(Query(), CancellationToken.None);

        Assert.Equal(AiErrors.NotConfigured, off.Error);
        Assert.Equal(AiErrors.NothingReturned, empty.Error);
        Assert.Equal(AiErrors.Busy, busy.Error);
    }
}

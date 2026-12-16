using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Ai;
using KaiNoteBook.Application.Templates;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using static KaiNoteBook.Application.UnitTests.TestDoubles.FakeAiClient;

namespace KaiNoteBook.Application.UnitTests.Queries;

public class ChatWithNotebookTests
{
    private static readonly User Owner = TestEntitlements.GoogleUser();
    private static readonly Guid OwnerId = Owner.Id;

    private static (Notebook Notebook, Page Page) NewNotebook(Template template = Template.Cornell)
    {
        var notebook = Notebook.Create(OwnerId, "Biology", Template.Blank);
        var page = notebook.AddPage(0, template);
        page.AddElement("text", 40, 60, 300, 40, 1, """{"text":"Cell membrane","size":"lg","color":"ink"}""");
        page.AddElement("list", 40, 120, 300, 80, 2, """{"style":"check","items":[{"id":"1","text":"Read chapter 3","checked":true},{"id":"2","text":"Draw a cell"}]}""");
        return (notebook, page);
    }

    private static ChatWithNotebookQuery Query(Notebook notebook, Page page, Guid? userId = null, string? email = null, string mode = "chat",
        string ask = "What is a cell membrane?", ChatTurn[]? turns = null, AttachedDocument[]? documents = null) =>
        new(notebook.Id, page.Id, userId ?? OwnerId, email, mode, turns ?? [new ChatTurn(true, ask, null, [])], documents ?? []);

    private static ChatWithNotebookQueryHandler Handler(Notebook notebook, Page page, FakeAiClient ai, FakeSearch? web = null, FakeSearch? videos = null, FakeAiUsageStore? usage = null, User? user = null, IEnumerable<CustomTemplate>? templates = null) =>
        new(new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), new FakeRepository<CustomTemplate>([.. BuiltInTemplateCatalog.All, .. templates ?? []]), ai,
            new SearchTools(web ?? new FakeSearch { IsConfigured = false }, videos ?? new FakeSearch { IsConfigured = false }), TimeProvider.System,
            TestEntitlements.For(user ?? Owner, usage: usage));

    private static async Task<List<AgentEvent>> Run(ChatWithNotebookQueryHandler handler, ChatWithNotebookQuery query)
    {
        var events = new List<AgentEvent>();
        await foreach (var e in handler.Handle(query, CancellationToken.None)) events.Add(e);
        return events;
    }

    private static AiToolCall Call(string name, string args, string id = "call-1") => new(id, name, args);

    [Fact]
    public async Task The_reply_streams_as_text_events_then_done_and_the_prompt_describes_the_page()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient();

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page));

        Assert.Equal(["text", "text", "done"], events.Select(e => e.Type));
        Assert.Equal("Hello world", string.Concat(events.Where(e => e.Type == "text").Select(e => e.Text)));
        var system = ai.LastChat!.System;
        Assert.Contains("<notebook title=\"Biology\">", system);
        Assert.Contains("Text (title): \"Cell membrane\"", system);
        Assert.Contains("Checklist: [x] Read chapter 3; [ ] Draw a cell", system);
        Assert.Contains("template cornell", system);
        Assert.Contains("Page template: Cornell notes.", system);
        Assert.Contains("Free areas on the current page: (0,216)", system);
        Assert.Equal("What is a cell membrane?", ai.LastChat.Messages.Single().Text);
        // An ordinary question is answered in text: no tools at all.
        Assert.Null(ai.LastChat.Tools);
    }

    [Fact]
    public async Task A_page_with_an_admin_made_template_gets_its_sections_in_the_prompt_and_one_without_sections_gets_none()
    {
        var sections = CustomTemplate.Create("Reading log", "d", "learning", "📖", TemplateSpec.Create("#ffffff", [],
            [TemplateZone.Create("title", "Title", "the book's title", ZoneKind.Field, 60, 60, 600, 40), TemplateZone.Create("notes", "Notes", "what stood out", ZoneKind.Flow, 60, 140, 700, 800)]), Guid.NewGuid());
        var paper = CustomTemplate.Create("Cream", "d", "basic", "📜", TemplateSpec.Blank, Guid.NewGuid());
        var notebook = Notebook.Create(OwnerId, "Reading", Template.Blank);
        var withSections = notebook.AddPage(0, TemplateChoice.Custom(sections.Id));
        var plain = notebook.AddPage(1, TemplateChoice.Custom(paper.Id));
        var ai = new FakeAiClient();

        await Run(Handler(notebook, withSections, ai, templates: [sections, paper]), Query(notebook, withSections, mode: "write"));
        var systemWithSections = ai.LastChat!.System;
        await Run(Handler(notebook, plain, ai, templates: [sections, paper]), Query(notebook, plain, mode: "write"));

        Assert.Contains($"template custom:{sections.Id}", systemWithSections);
        Assert.Contains("Page template: Reading log.", systemWithSections);
        Assert.Contains("- notes (\"Notes\"): what stood out", systemWithSections);
        Assert.Contains("a title (zone title)", systemWithSections);
        Assert.DoesNotContain("Page template:", ai.LastChat.System);
    }

    [Fact]
    public async Task A_selection_and_its_images_travel_with_the_message()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient();
        var turn = new ChatTurn(true, "Explain this", "E = mc²", ["data:image/png;base64,AAAA"]);

        await Run(Handler(notebook, page, ai), Query(notebook, page, turns: [turn]));

        var message = ai.LastChat!.Messages.Single();
        Assert.Equal("<selection>\nE = mc²\n(1 image of the selection attached.)\n</selection>\n\nExplain this", message.Text);
        Assert.Equal(["data:image/png;base64,AAAA"], message.ImageDataUrls);
    }

    [Fact]
    public async Task A_viewer_can_chat_but_a_stranger_cannot_and_nothing_reaches_the_model()
    {
        var (notebook, page) = NewNotebook();
        notebook.InviteByEmail("viewer@example.com", ShareRole.View);
        var viewerUser = TestEntitlements.GoogleUser("viewer@example.com");

        var viewer = await Run(Handler(notebook, page, new FakeAiClient(), user: viewerUser), Query(notebook, page, viewerUser.Id, "viewer@example.com"));
        var strangerAi = new FakeAiClient();
        var stranger = await Run(Handler(notebook, page, strangerAi), Query(notebook, page, Guid.NewGuid(), "x@example.com"));

        Assert.Equal("done", viewer[^1].Type);
        Assert.Equal([AgentEvent.ErrorType], stranger.Select(e => e.Type));
        Assert.Equal(NotebookApplicationErrors.NotFound, stranger[0].Message);
        Assert.Empty(strangerAi.Chats);
    }

    [Fact]
    public async Task A_chat_uses_one_AI_use_unless_the_model_never_answers_and_a_guest_or_a_spent_allowance_is_stopped_first()
    {
        var (notebook, page) = NewNotebook();
        var usage = new FakeAiUsageStore();

        await Run(Handler(notebook, page, new FakeAiClient(), usage: usage), Query(notebook, page));
        Assert.Equal(1, usage.TotalUsed);

        var down = new FakeAiClient { Turns = [[Result.Failure<AiStreamItem>(AiErrors.Busy)]] };
        var failed = await Run(Handler(notebook, page, down, usage: usage), Query(notebook, page));
        Assert.Equal(AiErrors.Busy, Assert.Single(failed).Message);
        Assert.Equal(1, usage.TotalUsed);

        var guest = User.CreateGuest();
        var guestNotebook = Notebook.Create(guest.Id, "Mine", Template.Blank);
        var guestPage = guestNotebook.AddPage(0);
        var guestAi = new FakeAiClient();
        var asGuest = await Run(Handler(guestNotebook, guestPage, guestAi, user: guest), Query(guestNotebook, guestPage, guest.Id));
        Assert.Equal(BillingApplicationErrors.GoogleRequired, Assert.Single(asGuest).Message);
        Assert.Empty(guestAi.Chats);

        for (var i = 1; i < new Application.Billing.PlanOptions().Free.AiUsesPerMonth!.Value; i++) await Run(Handler(notebook, page, new FakeAiClient(), usage: usage), Query(notebook, page));
        var spentAi = new FakeAiClient();
        var spent = await Run(Handler(notebook, page, spentAi, usage: usage), Query(notebook, page));
        Assert.Equal(BillingApplicationErrors.AiLimitReached, Assert.Single(spent).Message);
        Assert.Empty(spentAi.Chats);
    }

    [Fact]
    public async Task A_page_of_another_notebook_is_not_found()
    {
        var (notebook, page) = NewNotebook();
        var query = Query(notebook, page) with { PageId = Guid.NewGuid() };

        var events = await Run(Handler(notebook, page, new FakeAiClient()), query);

        Assert.Equal(NotebookApplicationErrors.PageNotFound, Assert.Single(events).Message);
    }

    [Fact]
    public async Task Bad_input_or_an_unconfigured_provider_is_reported_before_the_model_is_asked()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient();
        var handler = Handler(notebook, page, ai);

        var off = await Run(Handler(notebook, page, new FakeAiClient { IsConfigured = false }), Query(notebook, page));
        var endsWithAssistant = await Run(handler, Query(notebook, page, turns: [new ChatTurn(true, "Hi", null, []), new ChatTurn(false, "Hello", null, [])]));
        var badMode = await Run(handler, Query(notebook, page, mode: "delete-everything"));

        Assert.Equal(AiErrors.NotConfigured, Assert.Single(off).Message);
        Assert.Equal(AiErrors.ChatInvalid, Assert.Single(endsWithAssistant).Message);
        Assert.Equal(AiErrors.ChatInvalid, Assert.Single(badMode).Message);
        Assert.Empty(ai.Chats);
    }

    [Fact]
    public async Task A_failure_mid_reply_ends_the_stream_with_an_error_and_no_done()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient { Turns = [[Say("Hel"), Result.Failure<AiStreamItem>(AiErrors.Busy)]] };

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page));

        Assert.Equal(["text", "error"], events.Select(e => e.Type));
        Assert.Equal(AiErrors.Busy, events[1].Message);
    }

    [Fact]
    public async Task Long_documents_are_cut_to_fit_and_marked_truncated()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient();
        var documents = new[] { new AttachedDocument("book.pdf", new string('a', ChatPrompt.MaxDocumentChars + 5_000), false) };

        await Run(Handler(notebook, page, ai), Query(notebook, page, documents: documents));

        Assert.Contains("<document number=\"1\" name=\"book.pdf\"", ai.LastChat!.System);
        Assert.Contains("truncated=\"true\"", ai.LastChat.System);
        Assert.True(ai.LastChat.System.Length < ChatPrompt.MaxDocumentChars + 12_000);
    }

    [Fact]
    public async Task A_drawing_request_forces_the_drawing_tool_and_the_diagram_goes_to_the_browser_as_an_op()
    {
        var (notebook, page) = NewNotebook();
        var diagram = """{"title":"Cell","layout":"mindmap","nodes":[{"id":"a","label":"Nucleus"},{"id":"b","label":"Membrane"}],"edges":[{"from":"a","to":"b"}]}""";
        var ai = new FakeAiClient { Turns = [[Calls(Call("draw_diagram", diagram))], [Say("Drew a mind map.")]] };

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page, ask: "Draw a mind map of the cell"));

        // The first turn must draw, with thinking off; only drawing tools are offered in chat.
        var first = ai.Chats[0];
        Assert.Equal(AiToolChoice.Function("draw_diagram"), first.ToolChoice);
        Assert.False(first.Think);
        Assert.Equal(["draw_diagram", "draw_illustration", "draw_sketchnote"], first.Tools!.Select(t => t.Name).Order());
        Assert.Contains("Drawing guidelines (the user asked for a drawing):", first.System);

        var op = Assert.Single(events, e => e.Type == "op").Op!;
        Assert.Equal("drawing", (string?)op["op"]);
        Assert.Equal("diagram", (string?)op["kind"]);
        Assert.Equal(page.Id, (Guid)op["pageId"]!);
        // The backend draws it: pen strokes and labels come ready-made, with the browser's field names.
        var elements = op["variants"]![0]!.AsArray();
        Assert.Contains(elements, e => (string?)e!["type"] == "ink" && e["data"]!["points"]!.AsArray().Count > 0);
        Assert.Contains(elements, e => (string?)e!["type"] == "text" && (string?)e["data"]!["text"] == "Nucleus");
        Assert.All(elements, e => Assert.True((double)e!["w"]! >= 0 && (double)e["h"]! >= 0));
        Assert.Equal("Drew a mind map.", string.Concat(events.Where(e => e.Type == "text").Select(e => e.Text)).Trim());
        Assert.Equal("done", events[^1].Type);

        // The second turn sees the model's own call and the tool's answer.
        var history = ai.Chats[1].Messages;
        Assert.Equal(AiRole.Assistant, history[1].Role);
        Assert.Equal("draw_diagram", history[1].ToolCalls![0].Name);
        Assert.Equal(AiRole.Tool, history[2].Role);
        Assert.Equal("call-1", history[2].ToolCallId);
        Assert.Contains("\"nodes\":2", history[2].Text);
    }

    [Fact]
    public async Task A_drawing_asked_for_without_accents_is_recognised_too()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient();

        await Run(Handler(notebook, page, ai), Query(notebook, page, ask: "ve so do tu duy ve te bao"));

        Assert.Equal(AiToolChoice.Function("draw_diagram"), ai.LastChat!.ToolChoice);
    }

    [Fact]
    public async Task Write_mode_adds_elements_with_defaults_and_a_bad_call_is_reported_back_to_the_model()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient
        {
            Turns =
            [
                [Calls(Call("add_element", """{"type":"text","text":"Plan","size":"lg","color":"magenta"}""", "a"), Call("add_element", """{"type":"banana"}""", "b"))],
                [Say("Added a title.")],
            ],
        };

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page, mode: "write", ask: "Add a title"));

        var op = Assert.Single(events, e => e.Type == "op").Op!;
        Assert.Equal("add", (string?)op["op"]);
        Assert.Equal("text", (string?)op["element"]!["type"]);
        Assert.Equal("ink", (string?)op["element"]!["data"]!["color"]);
        Assert.Equal(AiToolChoice.Auto, ai.Chats[0].ToolChoice);
        Assert.Contains("add_element", ai.Chats[0].Tools!.Select(t => t.Name));
        Assert.DoesNotContain("draw_diagram", ai.Chats[0].Tools!.Select(t => t.Name));
        Assert.Contains("Template zones (pass as \"zone\"", ai.Chats[0].System);
        Assert.Contains("\"error\":\"type: must be one of", ai.Chats[1].Messages.Single(m => m.ToolCallId == "b").Text);
    }

    [Fact]
    public async Task Chat_mode_cannot_change_the_page_even_if_the_model_tries()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient { Turns = [[Calls(Call("delete_element", $$"""{"id":"{{Guid.NewGuid()}}"}"""))], [Say("Sorry.")]] };

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page));

        Assert.DoesNotContain(events, e => e.Type == "op");
        Assert.Contains("Only the drawing and search tools are available in chat mode.", ai.Chats[1].Messages[2].Text);
    }

    [Fact]
    public async Task Tool_calls_that_never_stop_end_with_a_final_turn_that_cannot_call_tools()
    {
        var (notebook, page) = NewNotebook();
        var ai = new FakeAiClient { Turns = [[Calls(Call("create_page", "{}"))]] };

        var events = await Run(Handler(notebook, page, ai), Query(notebook, page, mode: "write", ask: "Keep adding pages"));

        Assert.Equal(12, ai.Chats.Count);
        Assert.Equal(AiToolChoice.None, ai.Chats[^1].ToolChoice);
        Assert.Equal("done", events[^1].Type);
        // The workspace stops a runaway: only ten new pages are made.
        Assert.Equal(10, events.Count(e => e.Type == "op"));
    }

    [Fact]
    public void A_page_is_summarised_in_reading_order_with_shapes_and_ink_counted()
    {
        var (_, page) = NewNotebook(Template.Blank);
        page.AddElement("sticky", 400, 50, 200, 100, 3, """{"text":"Remember   the  quiz","color":"yellow"}""");
        page.AddElement("shape", 10, 300, 100, 50, 4, """{"kind":"rect","color":"ink","stroke":2,"fill":false}""");
        page.AddElement("ink", 10, 400, 100, 50, 5, """{"tool":"pen","color":"ink","size":2,"opacity":1,"points":[],"vw":1,"vh":1}""");

        var summary = PageDigest.Summarize(page.Elements);

        Assert.Equal(
            "- Text (title): \"Cell membrane\"\n- Sticky note: \"Remember the quiz\"\n- Checklist: [x] Read chapter 3; [ ] Draw a cell\n- 1 shape (boxes, lines or arrows)\n- 1 handwritten ink stroke (drawing or handwriting; not readable as text)",
            summary);
    }

    [Theory]
    [InlineData("Draw a diagram of the heart", true)]
    [InlineData("Make visual notes from this page", true)]
    [InlineData("vẽ sơ đồ quy trình", true)]
    [InlineData("ve so do tu duy", true)]
    [InlineData("Delete the diagram", false)]
    [InlineData("xoa so do nay", false)]
    [InlineData("Summarize this page", false)]
    [InlineData("I've read it, what next?", false)]
    public void Only_an_explicit_request_for_a_drawing_counts_as_one(string request, bool expected) =>
        Assert.Equal(expected, DrawingIntent.Wants(request));

    [Theory]
    [InlineData("Draw a diagram of the parts of the heart", true)]
    [InlineData("Draw a diagram of the software pipeline", false)]
    public void A_picture_of_a_physical_thing_is_an_illustration_not_boxes(string request, bool expected) =>
        Assert.Equal(expected, DrawingIntent.WantsIllustration(request));

    [Fact]
    public async Task A_search_is_offered_when_set_up_and_its_results_go_back_to_the_model_without_changing_the_page()
    {
        var (notebook, page) = NewNotebook();
        var web = new FakeSearch
        {
            Result = Result.Success<IReadOnlyList<SearchHit>>([new SearchHit("Game Awards", "https://example.com/goty", "The winners", "example.com")]),
        };
        var ai = new FakeAiClient
        {
            Turns = [[Calls(Call("web_search", """{"query":"game of the year 2026"}"""))], [Say("Here are the games.")]],
        };

        var events = await Run(Handler(notebook, page, ai, web), Query(notebook, page, ask: "Search the web for the top games of 2026"));

        Assert.Equal(["game of the year 2026"], web.Queries);
        Assert.DoesNotContain(events, e => e.Type == "op");
        Assert.Equal(["web_search"], ai.Chats[0].Tools!.Select(t => t.Name));
        Assert.Contains("web_search", ai.Chats[0].System);
        var answer = ai.Chats[1].Messages.Last(m => m.Role == AiRole.Tool);
        Assert.Contains("https://example.com/goty", answer.Text);
    }

    [Fact]
    public async Task A_failed_search_is_reported_to_the_model_and_a_missing_one_is_not_offered()
    {
        var (notebook, page) = NewNotebook();
        var videos = new FakeSearch { Result = Result.Failure<IReadOnlyList<SearchHit>>(SearchErrors.QuotaUsedUp) };
        var ai = new FakeAiClient
        {
            Turns = [[Calls(Call("youtube_search", """{"query":"rust tutorial"}"""))], [Say("Search is unavailable.")]],
        };

        var events = await Run(Handler(notebook, page, ai, videos: videos), Query(notebook, page, ask: "Find a video"));

        Assert.Equal(["youtube_search"], ai.Chats[0].Tools!.Select(t => t.Name));
        Assert.Contains(SearchErrors.QuotaUsedUp, ai.Chats[1].Messages.Last(m => m.Role == AiRole.Tool).Text);
        Assert.Equal("done", events[^1].Type);

        var plain = new FakeAiClient();
        await Run(Handler(notebook, page, plain), Query(notebook, page));
        Assert.Null(plain.LastChat!.Tools);
    }

    [Fact]
    public void The_workspace_updates_and_deletes_only_what_it_knows_and_keeps_changes_valid()
    {
        var (_, page) = NewNotebook(Template.Blank);
        var heading = page.Elements.First(e => e.Type == "text");
        var workspace = new AgentWorkspace(page.Id, page.Elements, [page.Id]);

        var renamed = workspace.Run("update_element", $$"""{"id":"{{heading.Id}}","text":"Membranes","x":20.4}""");
        var tooLong = workspace.Run("update_element", $$"""{"id":"{{heading.Id}}","text":"{{new string('x', 20_001)}}"}""");
        var unknown = workspace.Run("delete_element", $$"""{"id":"{{Guid.NewGuid()}}"}""");
        var deleted = workspace.Run("delete_element", $$"""{"id":"{{heading.Id}}"}""");
        var again = workspace.Run("delete_element", $$"""{"id":"{{heading.Id}}"}""");

        Assert.True(renamed.Ok);
        Assert.Equal("Membranes", (string?)renamed.Op!["data"]!["text"]);
        Assert.Equal(20L, (long)renamed.Op["place"]!["x"]!);
        Assert.False(tooLong.Ok);
        Assert.False(unknown.Ok);
        Assert.True(deleted.Ok);
        Assert.False(again.Ok);
    }
}

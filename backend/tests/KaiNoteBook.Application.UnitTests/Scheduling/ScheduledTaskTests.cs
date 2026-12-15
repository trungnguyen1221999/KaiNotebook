using System.Text.Json.Nodes;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Commands.Scheduling;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;
using static KaiNoteBook.Application.UnitTests.TestDoubles.FakeAiClient;

namespace KaiNoteBook.Application.UnitTests.Scheduling;

public class ScheduledTaskTests
{
    private static readonly User Owner = User.CreateFromGoogle("google-1", Email.Create("owner@example.com"), "Owner", null);
    private static readonly Guid OwnerId = Owner.Id;

    private static AiToolCall AddText(string text, string size = "md", string id = "call") =>
        new(id, "add_element", $$"""{"type":"text","text":"{{text}}","size":"{{size}}"}""");

    private static TaskDraft Draft(Guid? notebookId = null, string cron = "0 8 * * *") =>
        new("Morning news", "Summarize the top tech news every morning.", cron, "UTC", new TaskDestination(DestinationKind.Existing, notebookId, null), Template.Blank);

    private static (ScheduledTask Task, TaskRun Run, Notebook Notebook, Page Page) Scheduled(TaskOutput output = TaskOutput.Page, bool existingNotebook = true)
    {
        var notebook = Notebook.Create(OwnerId, "News", Template.Blank);
        var page = notebook.AddPage(0);
        var task = ScheduledTask.Create(
            OwnerId, "Morning news", "Summarize the top tech news every morning.", "0 8 * * *", "UTC", output,
            output == TaskOutput.Page ? (existingNotebook ? notebook.Id : Guid.NewGuid()) : null,
            output == TaskOutput.Notebook ? "Daily news" : null, Template.Blank, DateTimeOffset.UtcNow.AddHours(1));
        var run = task.StartRun(RunTrigger.Manual, DateTimeOffset.UtcNow);
        return (task, run, notebook, page);
    }

    private static ScheduledTaskRunner Runner(
        ScheduledTask task, TaskRun run, FakeRepository<Notebook> notebooks, FakeRepository<Page> pages, FakeAiClient ai, FakeUnitOfWork? uow = null,
        RecordingEmailSender? email = null, User? owner = null, FakeRepository<ScheduledTask>? tasks = null, FakeAiUsageStore? usage = null, FakeUserNotifier? notices = null)
    {
        tasks ??= new FakeRepository<ScheduledTask>(task);
        return new(tasks, new FakeRepository<TaskRun>(run), notebooks, pages, new FakeRepository<User>(owner ?? Owner), email ?? new RecordingEmailSender(), notices ?? new FakeUserNotifier(), ai,
            new SearchTools(new FakeSearch { IsConfigured = false }, new FakeSearch { IsConfigured = false }), uow ?? new FakeUnitOfWork(),
            TimeProvider.System, TestEntitlements.For(owner ?? Owner, notebooks, tasks, usage), new SchedulerOptions(), NullLogger<ScheduledTaskRunner>.Instance);
    }

    private static TaskDtoFactory Dtos(FakeRepository<Notebook>? notebooks = null) => new(notebooks ?? new FakeRepository<Notebook>(), TimeProvider.System, new SchedulerOptions());

    [Fact]
    public async Task A_run_writes_the_agents_elements_on_the_empty_last_page_and_records_the_outcome()
    {
        var (task, run, notebook, page) = Scheduled();
        var ai = new FakeAiClient
        {
            Turns = [[Calls(AddText("Tech news", "lg", "a"), AddText("Rust 2.0 shipped.", id: "b"))], [Say("Wrote the news.")]],
        };
        var uow = new FakeUnitOfWork();
        var usage = new FakeAiUsageStore();
        var notices = new FakeUserNotifier();

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai, uow, usage: usage, notices: notices).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.True(run.Status == RunStatus.Succeeded, run.Error);
        var done = Assert.Single(notices.Sent);
        Assert.Equal((OwnerId, UserEventKind.TaskRun, $"/dashboard/tasks/{task.Id}"), (done.UserId, done.Kind, done.Path));
        Assert.Contains("finished", done.Message);
        Assert.Equal(1, usage.TotalTaskRuns);
        Assert.Equal(0, usage.TotalUsed);
        Assert.Equal("Wrote the news.", run.Summary);
        Assert.Equal(2, run.Changes);
        Assert.Equal(page.Id, run.PageId);
        Assert.Equal(RunStatus.Succeeded, task.LastStatus);
        var ordered = page.Elements.OrderBy(e => e.ZIndex).ToList();
        Assert.Equal(["Tech news", "Rust 2.0 shipped."], ordered.Select(e => (string?)JsonNode.Parse(e.DataJson)!["text"]));
        // Stacked top to bottom, not on top of each other.
        Assert.True(ordered[1].Y >= ordered[0].Y + ordered[0].Height);
        Assert.Equal(1, uow.Saves);
        Assert.Contains("scheduled task", ai.Chats[0].System);
        Assert.DoesNotContain(ai.Chats[0].Tools!, t => t.Name.StartsWith("draw_"));
    }

    [Fact]
    public async Task A_run_that_writes_nothing_fails_and_leaves_no_notebook_behind()
    {
        var (task, run, _, _) = Scheduled(TaskOutput.Notebook);
        var notebooks = new FakeRepository<Notebook>();
        var pages = new FakeRepository<Page>();
        var ai = new FakeAiClient { Turns = [[Say("Nothing to write.")]] };
        var usage = new FakeAiUsageStore();
        var notices = new FakeUserNotifier();

        await Runner(task, run, notebooks, pages, ai, usage: usage, notices: notices).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Failed, run.Status);
        Assert.Contains("didn't finish", Assert.Single(notices.Sent).Message);
        Assert.Equal("The agent didn't write anything.", run.Error);
        // A run that failed is given back.
        Assert.Equal(0, usage.TotalTaskRuns);
        Assert.Equal(RunStatus.Failed, task.LastStatus);
        Assert.Empty(notebooks.Items);
        Assert.Empty(pages.Items);
    }

    [Fact]
    public async Task Each_run_of_a_per_run_task_makes_a_new_notebook_titled_with_the_date()
    {
        var (task, run, _, _) = Scheduled(TaskOutput.Notebook);
        var notebooks = new FakeRepository<Notebook>();
        var ai = new FakeAiClient { Turns = [[Calls(AddText("Hello"))], [Say("Done.")]] };

        await Runner(task, run, notebooks, new FakeRepository<Page>(), ai).ExecuteAsync(run.Id, CancellationToken.None);

        var created = Assert.Single(notebooks.Items);
        Assert.StartsWith("Daily news · ", created.Title);
        Assert.Equal(created.Id, run.NotebookId);
        Assert.Equal(RunStatus.Succeeded, run.Status);
    }

    [Fact]
    public async Task A_run_whose_notebook_was_deleted_fails_with_a_clear_reason()
    {
        var (task, run, _, _) = Scheduled(existingNotebook: false);

        await Runner(task, run, new FakeRepository<Notebook>(), new FakeRepository<Page>(), new FakeAiClient()).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Failed, run.Status);
        Assert.Equal(SchedulingApplicationErrors.NotebookDeleted, run.Error);
    }

    [Fact]
    public async Task A_model_error_fails_the_run_with_its_message()
    {
        var (task, run, notebook, page) = Scheduled();
        var ai = new FakeAiClient { Turns = [[Result.Failure<AiStreamItem>(AiErrors.Busy)]] };

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Failed, run.Status);
        Assert.Equal(AiErrors.Busy, run.Error);
        Assert.Empty(page.Elements);
    }

    [Fact]
    public async Task A_task_that_asks_for_a_diagram_gets_it_drawn_on_the_page()
    {
        var notebook = Notebook.Create(OwnerId, "News", Template.Blank);
        var page = notebook.AddPage(0);
        var task = ScheduledTask.Create(
            OwnerId, "Daily diagram", "Draw a diagram of the web app life cycle for me every morning.", "0 8 * * *", "UTC", TaskOutput.Page, notebook.Id, null, Template.Blank, DateTimeOffset.UtcNow.AddHours(1));
                    var run = task.StartRun(RunTrigger.Manual, DateTimeOffset.UtcNow);
        var diagram = new AiToolCall(
            "d", "draw_diagram",
            """{"title":"Web app life cycle","layout":"cycle","nodes":[{"id":"a","label":"Plan"},{"id":"b","label":"Build"},{"id":"c","label":"Deploy"}],"edges":[{"from":"a","to":"b"},{"from":"b","to":"c"},{"from":"c","to":"a"}]}""");
        var ai = new FakeAiClient { Turns = [[Calls(diagram)], [Say("Drew the life cycle.")]] };

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.True(run.Status == RunStatus.Succeeded, run.Error);
        Assert.Contains(ai.Chats[0].Tools!, t => t.Name == "draw_diagram");
        Assert.Contains(page.Elements, e => e.Type == "ink");
        Assert.Contains(page.Elements, e => e.Type == "text" && e.DataJson.Contains("Deploy"));
        Assert.All(page.Elements, e => Assert.True(e.X >= 0 && e.Y >= 0 && e.Y + e.Height <= FlowLayout.PageHeight, $"{e.Type} at {e.X},{e.Y} {e.Width}x{e.Height}"));
    }

    [Fact]
    public async Task A_task_that_does_not_ask_for_a_drawing_is_not_offered_the_drawing_tools()
    {
        var (task, run, notebook, page) = Scheduled();
        var ai = new FakeAiClient { Turns = [[Calls(AddText("Tech news", "lg"))], [Say("Done.")]] };

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.DoesNotContain(ai.Chats[0].Tools!, t => t.Name.StartsWith("draw_"));
    }

    [Fact]
    public async Task The_owner_is_emailed_when_a_run_succeeds_or_fails_unless_they_opted_out_or_are_a_guest()
    {
        var (task, run, notebook, page) = Scheduled();
        var ok = new FakeAiClient { Turns = [[Calls(AddText("Tech news", "lg"))], [Say("Wrote the news.")]] };
        var email = new RecordingEmailSender();

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ok, email: email).ExecuteAsync(run.Id, CancellationToken.None);

        var sent = Assert.Single(email.TaskRuns);
        Assert.Equal("owner@example.com", sent.To.Value);
        Assert.True(sent.Succeeded);
        Assert.Equal("Wrote the news.", sent.Summary);
        Assert.Equal(notebook.Id, sent.NotebookId);
        Assert.Equal("News", sent.NotebookTitle);

        var (failing, failRun, _, _) = Scheduled(TaskOutput.Notebook);
        var failEmail = new RecordingEmailSender();
        await Runner(failing, failRun, new FakeRepository<Notebook>(), new FakeRepository<Page>(), new FakeAiClient { Turns = [[Say("Nothing.")]] }, email: failEmail)
            .ExecuteAsync(failRun.Id, CancellationToken.None);
        var failed = Assert.Single(failEmail.TaskRuns);
        Assert.False(failed.Succeeded);
        Assert.Equal("The agent didn't write anything.", failed.Error);

        var (quiet, quietRun, quietNotebook, quietPage) = Scheduled();
        quiet.Update(quiet.Name, quiet.Instructions, quiet.Cron, quiet.TimeZone, quiet.Output, quiet.NotebookId, quiet.NotebookTitle, quiet.Template, quiet.NextRunAt, notifyByEmail: false);
        var quietEmail = new RecordingEmailSender();
        await Runner(quiet, quietRun, new FakeRepository<Notebook>(quietNotebook), new FakeRepository<Page>(quietPage), ok, email: quietEmail).ExecuteAsync(quietRun.Id, CancellationToken.None);
        Assert.Empty(quietEmail.TaskRuns);

        var guest = User.CreateGuest();
        var (guestTask, guestRun, guestNotebook, guestPage) = Scheduled();
        var guestEmail = new RecordingEmailSender();
        await Runner(guestTask, guestRun, new FakeRepository<Notebook>(guestNotebook), new FakeRepository<Page>(guestPage), ok, email: guestEmail, owner: guest)
            .ExecuteAsync(guestRun.Id, CancellationToken.None);
        Assert.Empty(guestEmail.TaskRuns);
    }

    [Fact]
    public async Task An_owner_who_turned_task_emails_off_in_settings_gets_none_even_when_the_task_has_them_on()
    {
        var owner = User.CreateFromGoogle("google-2", Email.Create("quiet@example.com"), "Quiet", null);
        owner.SetNotificationPreferences(null, notifyOnTaskRun: false);
        var notebook = Notebook.Create(owner.Id, "News", Template.Blank);
        var page = notebook.AddPage(0);
        var task = ScheduledTask.Create(owner.Id, "Morning news", "Summarize the top tech news.", "0 8 * * *", "UTC", TaskOutput.Page, notebook.Id, null, Template.Blank, DateTimeOffset.UtcNow.AddHours(1));
        var run = task.StartRun(RunTrigger.Manual, DateTimeOffset.UtcNow);
        var email = new RecordingEmailSender();
        var ai = new FakeAiClient { Turns = [[Calls(AddText("Tech news", "lg"))], [Say("Wrote the news.")]] };

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai, email: email, owner: owner).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Succeeded, run.Status);
        Assert.Empty(email.TaskRuns);
    }

    [Fact]
    public async Task A_mail_problem_does_not_undo_a_finished_run()
    {
        var (task, run, notebook, page) = Scheduled();
        var ai = new FakeAiClient { Turns = [[Calls(AddText("Tech news", "lg"))], [Say("Wrote the news.")]] };

        await Runner(task, run, new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), ai, email: new RecordingEmailSender { Fail = true })
            .ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Succeeded, run.Status);
        Assert.Single(page.Elements);
    }

    [Fact]
    public async Task Creating_a_task_checks_the_schedule_and_that_the_notebook_is_the_owners()
    {
        var notebook = Notebook.Create(OwnerId, "News", Template.Blank);
        var someoneElses = Notebook.Create(Guid.NewGuid(), "Private", Template.Blank);
        var tasks = new FakeRepository<ScheduledTask>();
        var notebooks = new FakeRepository<Notebook>(notebook, someoneElses);
        var uow = new FakeUnitOfWork();
        var handler = new CreateScheduledTaskCommandHandler(tasks, notebooks, new FakeRepository<Page>(), uow, Dtos(notebooks), TimeProvider.System, TestEntitlements.For(Owner, notebooks, tasks), new SchedulerOptions());

        var created = await handler.Handle(new(OwnerId, Draft(notebook.Id)), CancellationToken.None);
        var tooOften = await handler.Handle(new(OwnerId, Draft(notebook.Id, "*/5 * * * *")), CancellationToken.None);
        var notOwned = await handler.Handle(new(OwnerId, Draft(someoneElses.Id)), CancellationToken.None);
        var tooShort = await handler.Handle(new(OwnerId, Draft(notebook.Id) with { Instructions = "short" }), CancellationToken.None);

        Assert.True(created.IsSuccess);
        Assert.Equal("active", created.Value.Status);
        Assert.Equal("News", created.Value.Destination.Title);
        Assert.NotNull(created.Value.NextRunAt);
        Assert.Equal(CronSchedule.TooOften(15), tooOften.Error);
        Assert.Equal(SchedulingApplicationErrors.NotebookGone, notOwned.Error);
        Assert.False(tooShort.IsSuccess);
        Assert.Single(tasks.Items);
        Assert.Equal(1, uow.Saves);
    }

    [Fact]
    public async Task Pausing_stops_the_next_run_and_resuming_schedules_it_again()
    {
        var (task, _, _, _) = Scheduled();
        var handler = new SetScheduledTaskEnabledCommandHandler(new FakeRepository<ScheduledTask>(task), new FakeUnitOfWork(), Dtos(), TimeProvider.System);

        var paused = await handler.Handle(new(task.Id, OwnerId, false), CancellationToken.None);
        var resumed = await handler.Handle(new(task.Id, OwnerId, true), CancellationToken.None);
        var stranger = await handler.Handle(new(task.Id, Guid.NewGuid(), true), CancellationToken.None);

        Assert.Equal("paused", paused.Value.Status);
        Assert.Null(paused.Value.NextRunAt);
        Assert.Equal("active", resumed.Value.Status);
        Assert.NotNull(resumed.Value.NextRunAt);
        Assert.Equal(SchedulingApplicationErrors.TaskNotFound, stranger.Error);
    }

    [Fact]
    public async Task Run_now_queues_a_run_unless_one_is_already_going()
    {
        var (task, _, _, _) = Scheduled();
        var tasks = new FakeRepository<ScheduledTask>(task);
        var handler = new RunScheduledTaskNowCommandHandler(tasks, new FakeRepository<TaskRun>(), new FakeAiClient(), new FakeUnitOfWork(), Dtos(), TimeProvider.System, new SchedulerOptions(), TestEntitlements.For(Owner, tasks: tasks));
        var unconfigured = new RunScheduledTaskNowCommandHandler(
            tasks, new FakeRepository<TaskRun>(), new FakeAiClient { IsConfigured = false }, new FakeUnitOfWork(), Dtos(), TimeProvider.System, new SchedulerOptions(), TestEntitlements.For(Owner, tasks: tasks));

        var first = await handler.Handle(new(task.Id, OwnerId), CancellationToken.None);
        var second = await handler.Handle(new(task.Id, OwnerId), CancellationToken.None);
        var notSetUp = await unconfigured.Handle(new(task.Id, OwnerId), CancellationToken.None);

        Assert.Equal(RunStatus.Queued, first.Value.Status);
        Assert.Equal(RunTrigger.Manual, first.Value.Trigger);
        Assert.Equal(SchedulingApplicationErrors.AlreadyRunning, second.Error);
        Assert.Equal(AiErrors.NotConfigured, notSetUp.Error);
    }

    [Fact]
    public async Task A_run_that_counts_as_the_next_one_pushes_the_schedule_on_by_one_slot()
    {
        var (task, _, _, _) = Scheduled();
        var upcoming = task.NextRunAt!.Value;
        var handler = new RunScheduledTaskNowCommandHandler(
            new FakeRepository<ScheduledTask>(task), new FakeRepository<TaskRun>(), new FakeAiClient(), new FakeUnitOfWork(), Dtos(), TimeProvider.System, new SchedulerOptions(), TestEntitlements.For(Owner));

        await handler.Handle(new(task.Id, OwnerId, CountAsNextRun: true), CancellationToken.None);

        Assert.Equal(CronSchedule.Next(task.Cron, task.TimeZone, upcoming), task.NextRunAt);
        Assert.True(task.NextRunAt > upcoming);
    }

    [Theory]
    [InlineData("0 8 * * *", "UTC", null)]
    [InlineData("0 9 * * 1-5", "Europe/Helsinki", null)]
    [InlineData("*/10 * * * *", "UTC", "Runs must be at least 15 minutes apart.")]
    [InlineData("0 8 * *", "UTC", CronSchedule.Invalid)]
    [InlineData("0 8 * * *", "Mars/Olympus", CronSchedule.UnknownTimeZone)]
    [InlineData("0 0 31 2 *", "UTC", CronSchedule.NeverRuns)]
    public void Cron_schedules_are_checked(string cron, string zone, string? problem) =>
        Assert.Equal(problem, CronSchedule.Problem(cron, zone, minIntervalMinutes: 15));

    [Fact]
    public void The_shortest_gap_between_runs_comes_from_the_settings()
    {
        Assert.Null(CronSchedule.Problem("*/30 * * * *", "UTC", minIntervalMinutes: 15));
        Assert.Equal("Runs must be at least 60 minutes apart.", CronSchedule.Problem("*/30 * * * *", "UTC", minIntervalMinutes: 60));
            }

    [Fact]
    public void The_next_run_is_read_in_the_tasks_time_zone()
    {
        var after = new DateTimeOffset(2027, 1, 4, 5, 0, 0, TimeSpan.Zero);

        var next = CronSchedule.Next("0 9 * * *", "Europe/Helsinki", after);

        // 09:00 in Helsinki (UTC+2 in winter) is 07:00 UTC, and the database only takes UTC offsets.
        Assert.Equal(new DateTimeOffset(2027, 1, 4, 7, 0, 0, TimeSpan.Zero), next);
        Assert.Equal(TimeSpan.Zero, next!.Value.Offset);
    }

    private static JsonObject AddOp(string type, JsonObject data, Guid? id = null) =>
        new() { ["op"] = "add", ["id"] = (id ?? Guid.NewGuid()).ToString(), ["pageId"] = Guid.NewGuid().ToString(), ["element"] = new JsonObject { ["type"] = type, ["data"] = data }, ["place"] = new JsonObject() };

    [Fact]
    public void Flow_layout_stacks_elements_applies_updates_and_deletes_and_starts_a_page_when_asked()
    {
        var title = Guid.NewGuid();
        var removed = Guid.NewGuid();
        var ops = new List<JsonObject>
        {
            AddOp("text", new JsonObject { ["text"] = "Old title", ["size"] = "lg" }, title),
            AddOp("text", new JsonObject { ["text"] = "Remove me" }, removed),
            new() { ["op"] = "update", ["id"] = title.ToString(), ["data"] = new JsonObject { ["text"] = "New title" } },
            new() { ["op"] = "delete", ["id"] = removed.ToString() },
            AddOp("list", new JsonObject { ["style"] = "bullet", ["items"] = new JsonArray(new JsonObject { ["id"] = "1", ["text"] = "one" }) }),
            new() { ["op"] = "create_page", ["pageId"] = Guid.NewGuid().ToString() },
            AddOp("text", new JsonObject { ["text"] = "Second page" }),
        };

        var pages = FlowLayout.Compose(ops);

        Assert.Equal(2, pages.Count);
        Assert.Equal(2, pages[0].Elements.Count);
        Assert.Equal("New title", (string?)JsonNode.Parse(pages[0].Elements[0].DataJson)!["text"]);
        Assert.True(pages[0].Elements[1].Y > pages[0].Elements[0].Y + pages[0].Elements[0].Height);
        Assert.Single(pages[1].Elements);
        Assert.Equal(40, pages[1].Elements[0].Y);
    }

    [Fact]
    public void Flow_layout_continues_a_long_text_over_pages_and_keeps_everything_on_the_page()
    {
        var text = string.Join("\n", Enumerable.Range(1, 120).Select(i => $"Line {i} of a long note about something."));

        var pages = FlowLayout.Compose([AddOp("text", new JsonObject { ["text"] = text })]);

        Assert.True(pages.Count > 1);
        Assert.All(pages.SelectMany(p => p.Elements), e => Assert.True(e.Y + e.Height <= FlowLayout.PageHeight));
        Assert.Equal(text, string.Join("\n", pages.SelectMany(p => p.Elements).Select(e => (string?)JsonNode.Parse(e.DataJson)!["text"])));
    }
}

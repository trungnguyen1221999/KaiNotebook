using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Commands.Scheduling;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Billing;

public class EntitlementTests
{
    private static User Admin()
    {
        var admin = TestEntitlements.GoogleUser("admin@example.com");
        admin.PromoteToAdmin();
        return admin;
    }

    private static FakeRepository<Notebook> NotebooksOf(User user, int count) =>
        new([.. Enumerable.Range(0, count).Select(i => Notebook.Create(user.Id, $"Notebook {i}", Template.Blank))]);

    private static ScheduledTask NewTask(User user) =>
        ScheduledTask.Create(user.Id, "Daily", "Summarize the news every day.", "0 8 * * *", "UTC", TaskOutput.Notebook, null, "Daily news", Template.Blank, DateTimeOffset.UtcNow.AddHours(1));

    private static FakeRepository<ScheduledTask> TasksOf(User user, int count) =>
        new([.. Enumerable.Range(0, count).Select(_ => NewTask(user))]);

    [Fact]
    public void The_free_period_starts_on_the_accounts_monthly_anniversary()
    {
        var created = new DateTimeOffset(2026, 1, 31, 10, 0, 0, TimeSpan.Zero);

        var (start, end) = EntitlementService.FreePeriod(created, new DateTimeOffset(2026, 3, 15, 0, 0, 0, TimeSpan.Zero));
        var (firstStart, firstEnd) = EntitlementService.FreePeriod(created, created.AddHours(1));

        Assert.Equal(new DateTimeOffset(2026, 2, 28, 10, 0, 0, TimeSpan.Zero), start);
        Assert.Equal(new DateTimeOffset(2026, 3, 31, 10, 0, 0, TimeSpan.Zero), end);
        Assert.Equal(created, firstStart);
        Assert.Equal(new DateTimeOffset(2026, 2, 28, 10, 0, 0, TimeSpan.Zero), firstEnd);
    }

    [Fact]
    public async Task A_free_user_sees_the_free_limits_and_what_they_used_and_a_guest_cannot_use_AI()
    {
        var user = TestEntitlements.GoogleUser();
        var service = TestEntitlements.For(user, NotebooksOf(user, 3), TasksOf(user, 1), new FakeAiUsageStore());
        for (var i = 0; i < 4; i++) await service.ReserveAiUseAsync(user.Id, CancellationToken.None);

        var e = (await service.GetAsync(user.Id, CancellationToken.None))!;

        Assert.Equal(Plan.Free, e.Plan);
        Assert.True(e.CanUseAi);
        Assert.Equal(4, e.Ai.Used);
        Assert.Equal(20, e.Ai.Limit);
        Assert.NotNull(e.Ai.ResetsAt);
        Assert.Equal(new UsageDto(3, 5), e.Notebooks);
        Assert.Equal(new UsageDto(1, 50), e.Tasks);
        Assert.Equal(new AiUsageDto(0, 10, e.TaskRuns.ResetsAt), e.TaskRuns);
        Assert.NotNull(e.TaskRuns.ResetsAt);

        var guest = User.CreateGuest();
        Assert.False((await TestEntitlements.For(guest).GetAsync(guest.Id, CancellationToken.None))!.CanUseAi);
    }

    [Fact]
    public async Task An_admin_has_the_paid_plan_with_unlimited_notebooks_and_AI_and_250_task_runs()
    {
        var admin = Admin();

        var e = (await TestEntitlements.For(admin, NotebooksOf(admin, 9), TasksOf(admin, 3)).GetAsync(admin.Id, CancellationToken.None))!;

        Assert.Equal(Plan.Paid, e.Plan);
        Assert.True(e.Complimentary);
        Assert.Null(e.Ai.Limit);
        Assert.Null(e.Ai.ResetsAt);
        Assert.Null(e.Notebooks.Limit);
        Assert.Equal(250, e.TaskRuns.Limit);
        Assert.Equal(new UsageDto(3, 50), e.Tasks);
    }

    [Fact]
    public async Task The_limits_come_from_the_settings_and_a_nonsense_setting_is_refused()
    {
        var user = TestEntitlements.GoogleUser();
        var plans = new PlanOptions { Free = new PlanLimits { Notebooks = 2, AiUsesPerMonth = 3, TaskRunsPerMonth = 4 } };
        var service = TestEntitlements.For(user, NotebooksOf(user, 2), plans: plans);

        var blocked = await service.CheckCanCreateNotebookAsync(user.Id, CancellationToken.None);
        var e = (await service.GetAsync(user.Id, CancellationToken.None))!;

        Assert.Equal(BillingApplicationErrors.NotebookLimitReached, blocked.Error);
        Assert.Equal(new UsageDto(2, 2), e.Notebooks);
        Assert.Equal(3, e.Ai.Limit);
        Assert.Equal(new PlanLimitsDto(2, 3, 4), e.Plans.Free);
        Assert.Equal(250, e.Plans.Paid.TaskRunsPerMonth);
        Assert.Throws<InvalidOperationException>(() => new PlanCatalog(new PlanOptions { Free = new PlanLimits { Notebooks = 0 } }));
        Assert.Throws<InvalidOperationException>(() => new SchedulerOptions { StaleAfterMinutes = 5, RunBudgetMinutes = 5 }.Validate());
    }

    [Fact]
    public async Task A_plan_with_no_limit_still_logs_each_use_and_forgets_it_when_it_is_given_back()
    {
        var admin = Admin();
        var usage = new FakeAiUsageStore();
        var service = TestEntitlements.For(admin, usage: usage, plans: new PlanOptions { Paid = new PlanLimits { TaskRunsPerMonth = null } });

        var ai = await service.ReserveAiUseAsync(admin.Id, CancellationToken.None);
        var run = await service.ReserveTaskRunAsync(admin.Id, CancellationToken.None);

        Assert.Equal([UsageKind.AiUse, UsageKind.TaskRun], usage.Logged);
        // Nothing is counted against a plan with no limit.
        Assert.Equal(0, usage.TotalUsed);
        Assert.Equal(0, usage.TotalTaskRuns);

        await ai.Value.ReleaseAsync();

        Assert.Equal([UsageKind.TaskRun], usage.Logged);
    }

    [Fact]
    public async Task A_free_user_cannot_create_a_sixth_notebook_but_an_admin_can()
    {
        var user = TestEntitlements.GoogleUser();
        var full = NotebooksOf(user, 5);
        var admin = Admin();
        var adminNotebooks = NotebooksOf(admin, 9);

        var blocked = await new CreateNotebookCommandHandler(full, new FakeRepository<Page>(), new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<CustomTemplate>(), TestEntitlements.For(user, full))
            .Handle(new(user.Id, "One more", Template.Blank), CancellationToken.None);
        var allowed = await new CreateNotebookCommandHandler(adminNotebooks, new FakeRepository<Page>(), new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<CustomTemplate>(), TestEntitlements.For(admin, adminNotebooks))
            .Handle(new(admin.Id, "One more", Template.Blank), CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.NotebookLimitReached, blocked.Error);
        Assert.Equal(5, full.Items.Count);
        Assert.True(allowed.IsSuccess);
    }

    [Fact]
    public async Task Tasks_need_a_Google_account_and_how_many_can_exist_is_capped_for_every_plan()
    {
        var user = TestEntitlements.GoogleUser();
        var notebooks = new FakeRepository<Notebook>();
        var guest = User.CreateGuest();
        var cap = new SchedulerOptions { MaxTasksPerUser = 2 };
        var draft = new TaskDraft("Daily", "Summarize the news every day.", "0 8 * * *", "UTC", new TaskDestination(DestinationKind.PerRun, null, "Daily news"), Template.Blank);
        CreateScheduledTaskCommandHandler Handler(User who, FakeRepository<ScheduledTask> existing) =>
            new(existing, notebooks, new FakeRepository<Page>(), new FakeUnitOfWork(), new TaskDtoFactory(notebooks, TimeProvider.System, cap), TimeProvider.System,
                TestEntitlements.For(who, notebooks, existing, scheduler: cap), cap);

        var third = await Handler(user, TasksOf(user, 2)).Handle(new(user.Id, draft), CancellationToken.None);
        var asGuest = await Handler(guest, new FakeRepository<ScheduledTask>()).Handle(new(guest.Id, draft), CancellationToken.None);
        var second = await Handler(user, TasksOf(user, 1)).Handle(new(user.Id, draft), CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.TaskCapReached, third.Error);
        Assert.False(BillingApplicationErrors.IsLimit(third.Error));
        Assert.Equal(BillingApplicationErrors.GoogleRequired, asGuest.Error);
        Assert.True(second.IsSuccess);
    }

    [Fact]
    public async Task A_free_user_has_ten_task_runs_a_month_and_run_now_and_the_scheduler_stop_at_the_limit()
    {
        var user = TestEntitlements.GoogleUser();
        var usage = new FakeAiUsageStore();
        var service = TestEntitlements.For(user, usage: usage);

        // A run that failed is given back.
        await (await service.ReserveTaskRunAsync(user.Id, CancellationToken.None)).Value.ReleaseAsync();
        Assert.Equal(0, usage.TotalTaskRuns);

        for (var i = 0; i < 10; i++) Assert.True((await service.ReserveTaskRunAsync(user.Id, CancellationToken.None)).IsSuccess);
        var eleventh = await service.ReserveTaskRunAsync(user.Id, CancellationToken.None);
        var check = await service.CheckCanStartTaskRunAsync(user.Id, CancellationToken.None);
        var e = (await service.GetAsync(user.Id, CancellationToken.None))!;

        Assert.Equal(BillingApplicationErrors.TaskRunLimitReached, eleventh.Error);
        Assert.Equal(BillingApplicationErrors.TaskRunLimitReached, check.Error);
        Assert.True(BillingApplicationErrors.IsLimit(check.Error));
        Assert.Equal(10, e.TaskRuns.Used);
        // Task runs and AI uses are separate allowances.
        Assert.True((await service.ReserveAiUseAsync(user.Id, CancellationToken.None)).IsSuccess);
    }

    [Fact]
    public async Task A_run_over_the_allowance_fails_without_asking_the_model_and_for_a_new_notebook_over_the_limit_too()
    {
        var user = TestEntitlements.GoogleUser();
        var task = NewTask(user);
        var usage = new FakeAiUsageStore();
        var service = TestEntitlements.For(user, usage: usage);
        for (var i = 0; i < 10; i++) await service.ReserveTaskRunAsync(user.Id, CancellationToken.None);
        var run = task.StartRun(RunTrigger.Schedule, DateTimeOffset.UtcNow);
        var ai = new FakeAiClient();

        await Runner(run, new FakeRepository<Notebook>(), ai, user, new FakeRepository<ScheduledTask>(task), usage).ExecuteAsync(run.Id, CancellationToken.None);

        Assert.Equal(RunStatus.Failed, run.Status);
        Assert.Equal(BillingApplicationErrors.TaskRunLimitReached, run.Error);
        Assert.Empty(ai.Chats);
        Assert.Equal(10, usage.TotalTaskRuns);

        var full = NotebooksOf(user, 5);
        var second = task.StartRun(RunTrigger.Schedule, DateTimeOffset.UtcNow);

        await Runner(second, full, ai, user, new FakeRepository<ScheduledTask>(task), new FakeAiUsageStore()).ExecuteAsync(second.Id, CancellationToken.None);

        Assert.Equal(BillingApplicationErrors.NotebookLimitReached, second.Error);
        Assert.Empty(ai.Chats);
        Assert.Equal(5, full.Items.Count);
    }

    private static ScheduledTaskRunner Runner(TaskRun run, FakeRepository<Notebook> notebooks, FakeAiClient ai, User owner, FakeRepository<ScheduledTask> tasks, FakeAiUsageStore usage) =>
        new(tasks, new FakeRepository<TaskRun>(run), notebooks, new FakeRepository<Page>(), new FakeRepository<User>(owner), new RecordingEmailSender(), new FakeUserNotifier(), ai,
            new SearchTools(new FakeSearch { IsConfigured = false }, new FakeSearch { IsConfigured = false }), new FakeUnitOfWork(), TimeProvider.System,
            TestEntitlements.For(owner, notebooks, tasks, usage), new SchedulerOptions(), NullLogger<ScheduledTaskRunner>.Instance);
}

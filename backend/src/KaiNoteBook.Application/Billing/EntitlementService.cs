using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Application.Specifications.Billing;
using KaiNoteBook.Application.Specifications.Notebooks;
using KaiNoteBook.Application.Specifications.Scheduling;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.Billing;

/// <summary>One use taken from a user's allowance (an AI use or a scheduled task run); give it back when it produced nothing.</summary>
public sealed class AiReservation
{
    private Func<Task>? _release;

    internal AiReservation(Func<Task>? release)
    {
        _release = release;
    }

    public Task ReleaseAsync() => Interlocked.Exchange(ref _release, null)?.Invoke() ?? Task.CompletedTask;
}

/// <summary>
/// Decides what a user's plan allows and counts their AI uses. Every limit is checked here, in the backend, so
/// the pages only mirror it.
/// </summary>
public sealed class EntitlementService
{
    private readonly IRepository<User> _users;
    private readonly IRepository<Notebook> _notebooks;
    private readonly IRepository<ScheduledTask> _tasks;
    private readonly IAiUsageStore _usage;
    private readonly PlanCatalog _plans;
    private readonly SchedulerOptions _scheduler;
    private readonly IRepository<Subscription> _subscriptions;
    private readonly IPaymentGateway _payments;
    private readonly TimeProvider _clock;

    public EntitlementService(
        IRepository<User> users,
        IRepository<Notebook> notebooks,
        IRepository<ScheduledTask> tasks,
        IAiUsageStore usage,
        PlanCatalog plans,
        SchedulerOptions scheduler,
        IRepository<Subscription> subscriptions,
        IPaymentGateway payments,
        TimeProvider clock)
    {
        _users = users;
        _notebooks = notebooks;
        _tasks = tasks;
        _usage = usage;
        _plans = plans;
        _scheduler = scheduler;
        _subscriptions = subscriptions;
        _payments = payments;
        _clock = clock;
    }

    /// <summary>
    /// The plan a user is on: the paid plan for admins (free of charge) and for anyone whose subscription is paid up, otherwise
    /// the free plan. A payment that failed keeps the paid plan for a short grace period while it is retried.
    /// </summary>
    public static Plan PlanFor(User user, Subscription? subscription, DateTimeOffset now, TimeSpan grace) =>
        user.Role == Role.Admin || user.HasComplimentaryPro(now) || subscription?.GrantsPro(now, grace) == true ? Plan.Paid : Plan.Free;

    private async Task<(Plan Plan, Subscription? Subscription)> PlanOfAsync(User user, CancellationToken cancellationToken)
    {
        var subscription = await _subscriptions.FirstOrDefaultAsync(new SubscriptionByUserSpecification(user.Id), cancellationToken);
        return (PlanFor(user, subscription, _clock.GetUtcNow(), _plans.PastDueGrace), subscription);
    }

    /// <summary>
    /// The free plan's AI period: a month long, starting on the account's monthly anniversary (its day of the month,
    /// kept as close as short months allow).
    /// </summary>
    public static (DateTimeOffset Start, DateTimeOffset End) FreePeriod(DateTimeOffset createdAt, DateTimeOffset now)
    {
        var anchor = createdAt.ToUniversalTime();
        var months = (now.Year - anchor.Year) * 12 + now.Month - anchor.Month;
        if (months < 0) months = 0;
        var start = anchor.AddMonths(months);
        if (start > now)
        {
            months--;
            start = anchor.AddMonths(months);
        }

        return (start, anchor.AddMonths(months + 1));
    }

    public async Task<EntitlementsDto?> GetAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return null;

        var (plan, subscription) = await PlanOfAsync(user, cancellationToken);
        var limits = _plans.For(plan);
        var (start, end) = FreePeriod(user.CreatedAt, _clock.GetUtcNow());

        var aiUsed = limits.AiUsesPerMonth is null ? 0 : await _usage.GetUsedAsync(user.Id, start, cancellationToken);
        var runsUsed = limits.TaskRunsPerMonth is null ? 0 : await _usage.GetTaskRunsUsedAsync(user.Id, start, cancellationToken);
        var notebooks = limits.Notebooks is null ? 0 : (await _notebooks.ListAsync(new NotebooksByOwnerSpecification(user.Id), cancellationToken)).Count;
        var tasks = (await _tasks.ListAsync(new ScheduledTasksByOwnerSpecification(user.Id), cancellationToken)).Count;

        return new EntitlementsDto(
            plan,
            Complimentary: user.Role == Role.Admin || user.HasComplimentaryPro(_clock.GetUtcNow()),
            CanUseAi: user.AccountType == AccountType.Google,
            new AiUsageDto(aiUsed, limits.AiUsesPerMonth, limits.AiUsesPerMonth is null ? null : end),
            new UsageDto(notebooks, limits.Notebooks),
            new UsageDto(tasks, _scheduler.MaxTasksPerUser),
            new AiUsageDto(runsUsed, limits.TaskRunsPerMonth, limits.TaskRunsPerMonth is null ? null : end),
            PlansDto.From(_plans, _payments.IsConfigured),
            subscription is { ProviderSubscriptionId: not null } ? SubscriptionDto.From(subscription, _plans.PastDueGrace) : null);
    }

    /// <summary>Takes one AI use for a chat message, an Explain or a voice-note session.</summary>
    public async Task<Result<AiReservation>> ReserveAiUseAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return Result.Failure<AiReservation>(UserApplicationErrors.NotFound);
        if (user.AccountType != AccountType.Google) return Result.Failure<AiReservation>(BillingApplicationErrors.GoogleRequired);

        var limit = _plans.For((await PlanOfAsync(user, cancellationToken)).Plan).AiUsesPerMonth;
        if (limit is null)
        {
            // No counter on this plan, but the use is still logged for the admin's reports.
            await _usage.LogUseAsync(user.Id, UsageKind.AiUse, cancellationToken);
            return Result.Success(new AiReservation(() => _usage.ForgetUseAsync(user.Id, UsageKind.AiUse, CancellationToken.None)));
        }

        var (start, _) = FreePeriod(user.CreatedAt, _clock.GetUtcNow());
        if (!await _usage.TryReserveAsync(user.Id, start, limit.Value, cancellationToken))
            return Result.Failure<AiReservation>(BillingApplicationErrors.AiLimitReached);

        return Result.Success(new AiReservation(() => _usage.ReleaseAsync(user.Id, start, CancellationToken.None)));
    }

    public async Task<Result> CheckCanCreateNotebookAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);

        var limit = _plans.For((await PlanOfAsync(user, cancellationToken)).Plan).Notebooks;
        if (limit is null) return Result.Success();

        var owned = (await _notebooks.ListAsync(new NotebooksByOwnerSpecification(user.Id), cancellationToken)).Count;
        return owned >= limit ? Result.Failure(BillingApplicationErrors.NotebookLimitReached) : Result.Success();
    }

    /// <summary>Tasks run the AI, so they need a Google account. How many exist is capped the same for every plan; what a plan limits is how often they run.</summary>
    public async Task<Result> CheckCanCreateTaskAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);
        if (user.AccountType != AccountType.Google) return Result.Failure(BillingApplicationErrors.GoogleRequired);

        var existing = (await _tasks.ListAsync(new ScheduledTasksByOwnerSpecification(user.Id), cancellationToken)).Count;
        return existing >= _scheduler.MaxTasksPerUser ? Result.Failure(BillingApplicationErrors.TaskCapReached) : Result.Success();
    }

    /// <summary>Whether a task run could start now: a Google account, and an allowance that isn't used up. Takes nothing.</summary>
    public async Task<Result> CheckCanStartTaskRunAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return Result.Failure(UserApplicationErrors.NotFound);
        if (user.AccountType != AccountType.Google) return Result.Failure(BillingApplicationErrors.GoogleRequired);

        var limit = _plans.For((await PlanOfAsync(user, cancellationToken)).Plan).TaskRunsPerMonth;
        if (limit is null) return Result.Success();

        var (start, _) = FreePeriod(user.CreatedAt, _clock.GetUtcNow());
        return await _usage.GetTaskRunsUsedAsync(user.Id, start, cancellationToken) >= limit ? Result.Failure(BillingApplicationErrors.TaskRunLimitReached) : Result.Success();
    }

    /// <summary>Takes one scheduled task run from the owner's allowance, scheduled or started by hand. Give it back if the run fails.</summary>
    public async Task<Result<AiReservation>> ReserveTaskRunAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await _users.FindByIdAsync(userId, cancellationToken);
        if (user is null) return Result.Failure<AiReservation>(UserApplicationErrors.NotFound);
        if (user.AccountType != AccountType.Google) return Result.Failure<AiReservation>(BillingApplicationErrors.GoogleRequired);

        var limit = _plans.For((await PlanOfAsync(user, cancellationToken)).Plan).TaskRunsPerMonth;
        if (limit is null)
        {
            await _usage.LogUseAsync(user.Id, UsageKind.TaskRun, cancellationToken);
            return Result.Success(new AiReservation(() => _usage.ForgetUseAsync(user.Id, UsageKind.TaskRun, CancellationToken.None)));
        }

        var (start, _) = FreePeriod(user.CreatedAt, _clock.GetUtcNow());
        if (!await _usage.TryReserveTaskRunAsync(user.Id, start, limit.Value, cancellationToken))
            return Result.Failure<AiReservation>(BillingApplicationErrors.TaskRunLimitReached);

        return Result.Success(new AiReservation(() => _usage.ReleaseTaskRunAsync(user.Id, start, CancellationToken.None)));
    }
}

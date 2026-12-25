using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Notebooks;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// <see cref="IAdminReadStore"/> over the database: aggregate and paged queries for the admin dashboard. Everything is read-only
/// (<c>AsNoTracking</c>) and returns counts and account facts, never notebook content.
/// </summary>
internal sealed class AdminReadStore : IAdminReadStore
{
    private readonly ApplicationDbContext _db;

    public AdminReadStore(ApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<AdminCounts> GetCountsAsync(DateTimeOffset stuckBefore, CancellationToken cancellationToken = default)
    {
        var stuck = stuckBefore.ToUniversalTime();

        // One after the other: a DbContext runs one query at a time.
        var users = _db.Users.AsNoTracking().Where(u => u.Role != Role.DemoAdmin && u.Role != Role.System);
        var total = await users.CountAsync(cancellationToken);
        var google = await users.CountAsync(u => u.AccountType == AccountType.Google, cancellationToken);
        var admins = await users.CountAsync(u => u.Role == Role.Admin, cancellationToken);

        // The samples belong to the system account and are not anyone's work, so they are not counted.
        var notebooks = await _db.Notebooks.AsNoTracking().CountAsync(n => n.OwnerId != SampleNotebooks.OwnerId, cancellationToken);
        var tasks = await _db.ScheduledTasks.AsNoTracking().CountAsync(cancellationToken);
        var enabled = await _db.ScheduledTasks.AsNoTracking().CountAsync(t => t.Enabled, cancellationToken);
        var stuckRuns = await _db.TaskRuns.AsNoTracking()
            .CountAsync(r => (r.Status == RunStatus.Queued || r.Status == RunStatus.Running) && r.CreatedAt < stuck, cancellationToken);

        return new AdminCounts(total, google, total - google, admins, notebooks, tasks, enabled, stuckRuns);
    }

    public async Task<RangeStatsDto> GetRangeStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();

        var signups = await _db.Users.AsNoTracking().CountAsync(u => u.CreatedAt >= start && u.CreatedAt < end && u.Role != Role.DemoAdmin && u.Role != Role.System, cancellationToken);
        var notebooks = await _db.Notebooks.AsNoTracking().CountAsync(n => n.CreatedAt >= start && n.CreatedAt < end && n.OwnerId != SampleNotebooks.OwnerId, cancellationToken);

        var events = _db.Set<UsageEventRow>().AsNoTracking().Where(e => e.OccurredAt >= start && e.OccurredAt < end);
        var aiUses = await events.CountAsync(e => e.Kind == UsageEventRow.AiUse, cancellationToken);
        var taskRuns = await events.CountAsync(e => e.Kind == UsageEventRow.TaskRun, cancellationToken);

        var runs = _db.TaskRuns.AsNoTracking().Where(r => r.CreatedAt >= start && r.CreatedAt < end);
        var runCount = await runs.CountAsync(cancellationToken);
        var failed = await runs.CountAsync(r => r.Status == RunStatus.Failed, cancellationToken);

        return new RangeStatsDto(signups, notebooks, aiUses, taskRuns, runCount, failed);
    }

    public async Task<IReadOnlyList<DayStatsDto>> GetDailyAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();

        var signups = await _db.Users.AsNoTracking()
            .Where(u => u.CreatedAt >= start && u.CreatedAt < end && u.Role != Role.System)
            .GroupBy(u => new { u.CreatedAt.Year, u.CreatedAt.Month, u.CreatedAt.Day })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Day, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var events = await _db.Set<UsageEventRow>().AsNoTracking()
            .Where(e => e.OccurredAt >= start && e.OccurredAt < end)
            .GroupBy(e => new { e.Kind, e.OccurredAt.Year, e.OccurredAt.Month, e.OccurredAt.Day })
            .Select(g => new { g.Key.Kind, g.Key.Year, g.Key.Month, g.Key.Day, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var runs = await _db.TaskRuns.AsNoTracking()
            .Where(r => r.CreatedAt >= start && r.CreatedAt < end)
            .GroupBy(r => new { r.CreatedAt.Year, r.CreatedAt.Month, r.CreatedAt.Day })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Day, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var days = new Dictionary<DateOnly, int[]>();
        void Add(int year, int month, int day, int slot, int count)
        {
            var key = new DateOnly(year, month, day);
            if (!days.TryGetValue(key, out var row)) days[key] = row = new int[4];
            row[slot] += count;
        }

        foreach (var s in signups) Add(s.Year, s.Month, s.Day, 0, s.Count);
        foreach (var e in events) Add(e.Year, e.Month, e.Day, e.Kind == UsageEventRow.TaskRun ? 2 : 1, e.Count);
        foreach (var r in runs) Add(r.Year, r.Month, r.Day, 3, r.Count);

        return [.. days.OrderBy(d => d.Key).Select(d => new DayStatsDto(d.Key, d.Value[0], d.Value[1], d.Value[2], d.Value[3]))];
    }

    public async Task<AdminSubscriptionCounts> GetSubscriptionCountsAsync(DateTimeOffset now, DateTimeOffset graceCutoff, CancellationToken cancellationToken = default)
    {
        var cutoff = graceCutoff.ToUniversalTime();
        var recent = now.AddDays(-30).ToUniversalTime();
        var subs = _db.Subscriptions.AsNoTracking();

        var active = await subs.CountAsync(s => s.Status == SubscriptionStatus.Active, cancellationToken);
        var pastDue = await subs.CountAsync(s => s.Status == SubscriptionStatus.PastDue, cancellationToken);
        // "Paid up" is defined once, on Subscription, and the same rule is applied here.
        var paidUpSubs = subs.Where(Subscription.PaidUpAt(cutoff));
        var paidUp = await paidUpSubs.CountAsync(cancellationToken);
        var ending = await paidUpSubs.CountAsync(s => s.CancelAtPeriodEnd, cancellationToken);
        var canceled = await subs.CountAsync(s => s.Status == SubscriptionStatus.Canceled && s.UpdatedAt >= recent, cancellationToken);

        return new AdminSubscriptionCounts(active, pastDue, paidUp, ending, canceled);
    }

    public async Task<PagedDto<AdminUserRowDto>> ListUsersAsync(AdminUserFilter filter, DateTimeOffset now, DateTimeOffset graceCutoff, int page, int pageSize, CancellationToken cancellationToken = default)
    {
        now = now.ToUniversalTime();
        var cutoff = graceCutoff.ToUniversalTime();

        IQueryable<User> users;
        if (filter.Search is { } search)
        {
            // The email is stored through a value converter, so a substring search is written in SQL; % and _ in what was typed are literal.
            var pattern = "%" + search.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            users = filter.SearchEmails
                ? _db.Users.FromSqlInterpolated($"SELECT * FROM users WHERE email ILIKE {pattern} ESCAPE '\\' OR name ILIKE {pattern} ESCAPE '\\'").AsNoTracking()
                : _db.Users.FromSqlInterpolated($"SELECT * FROM users WHERE name ILIKE {pattern} ESCAPE '\\'").AsNoTracking();
        }
        else
        {
            users = _db.Users.AsNoTracking();
        }

        users = users.Where(u => u.Role != Role.System);
        if (filter.AccountType is { } accountType) users = users.Where(u => u.AccountType == accountType);
        if (filter.Role is { } role) users = users.Where(u => u.Role == role);

        var joined = from u in users
                     join s in _db.Subscriptions.AsNoTracking() on u.Id equals s.UserId into subs
                     from s in subs.DefaultIfEmpty()
                     select new { User = u, Subscription = s };

        // The users who are on the paid plan without being admins, by the one rule each: a subscription that is paid up, or a plan an admin gave.
        var payingUsers = _db.Subscriptions.AsNoTracking().Where(Subscription.PaidUpAt(cutoff)).Select(s => s.UserId);
        var giftedUsers = _db.Users.AsNoTracking().Where(User.ComplimentaryProAt(now)).Select(u => u.Id);
        if (filter.Plan == "Pro")
            joined = joined.Where(x => x.User.Role == Role.Admin || payingUsers.Contains(x.User.Id) || giftedUsers.Contains(x.User.Id));
        else if (filter.Plan == "Free")
            joined = joined.Where(x => x.User.Role != Role.Admin && !payingUsers.Contains(x.User.Id) && !giftedUsers.Contains(x.User.Id));

        var total = await joined.CountAsync(cancellationToken);

        var ordered = filter.Sort switch
        {
            "oldest" => joined.OrderBy(x => x.User.CreatedAt).ThenBy(x => x.User.Id),
            "email" => joined.OrderBy(x => x.User.Email).ThenBy(x => x.User.Id),
            _ => joined.OrderByDescending(x => x.User.CreatedAt).ThenBy(x => x.User.Id),
        };

        var rows = await ordered
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new
            {
                x.User,
                x.Subscription,
                Notebooks = _db.Notebooks.Count(n => n.OwnerId == x.User.Id),
                Tasks = _db.ScheduledTasks.Count(t => t.OwnerId == x.User.Id),
            })
            .ToListAsync(cancellationToken);

        var items = rows.Select(r => new AdminUserRowDto(
            r.User.Id,
            r.User.Email?.Value,
            r.User.Name,
            r.User.AccountType,
            r.User.Role,
            IsPro(r.User, r.Subscription, now, cutoff) ? "Pro" : "Free",
            r.Subscription?.Status.ToString(),
            r.User.CreatedAt,
            r.Notebooks,
            r.Tasks)).ToList();

        return new PagedDto<AdminUserRowDto>(items, page, pageSize, total);
    }

    private static bool IsPro(User user, Subscription? subscription, DateTimeOffset now, DateTimeOffset graceCutoff) =>
        user.Role == Role.Admin || user.HasComplimentaryPro(now) || subscription?.IsPaidUp(graceCutoff) == true;

    public async Task<AdminUserData?> GetUserAsync(Guid userId, int recentRuns, CancellationToken cancellationToken = default)
    {
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (user is null) return null;

        var subscription = await _db.Subscriptions.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == userId, cancellationToken);
        var notebooks = await _db.Notebooks.AsNoTracking().CountAsync(n => n.OwnerId == userId, cancellationToken);
        var tasks = await _db.ScheduledTasks.AsNoTracking().CountAsync(t => t.OwnerId == userId, cancellationToken);
        var enabled = await _db.ScheduledTasks.AsNoTracking().CountAsync(t => t.OwnerId == userId && t.Enabled, cancellationToken);

        var runs = await (from r in _db.TaskRuns.AsNoTracking()
                          where r.OwnerId == userId
                          join t in _db.ScheduledTasks.AsNoTracking() on r.TaskId equals t.Id
                          orderby r.CreatedAt descending
                          select new { r.Id, TaskName = t.Name, r.Status, r.Trigger, r.CreatedAt, r.FinishedAt, r.Error })
            .Take(recentRuns)
            .ToListAsync(cancellationToken);

        return new AdminUserData(
            user,
            subscription,
            notebooks,
            tasks,
            enabled,
            [.. runs.Select(r => new AdminRunDto(r.Id, r.TaskName, r.Status, r.Trigger, r.CreatedAt, r.FinishedAt, r.Error))]);
    }

    public async Task<IReadOnlyList<AdminSubscriptionDto>> ListSubscriptionsAsync(int take, CancellationToken cancellationToken = default)
    {
        var rows = await (from s in _db.Subscriptions.AsNoTracking()
                          where s.Status != SubscriptionStatus.None
                          join u in _db.Users.AsNoTracking() on s.UserId equals u.Id
                          orderby s.UpdatedAt descending
                          select new { Subscription = s, u.Email })
            .Take(take)
            .ToListAsync(cancellationToken);

        return [.. rows.Select(r => AdminSubscriptionDto.From(r.Subscription, r.Email?.Value))];
    }

    public async Task<IReadOnlyList<Subscription>> ListPaidUpSubscriptionsAsync(DateTimeOffset graceCutoff, CancellationToken cancellationToken = default) =>
        await _db.Subscriptions.AsNoTracking().Where(Subscription.PaidUpAt(graceCutoff.ToUniversalTime())).ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Payment>> ListPaymentsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var start = from.ToUniversalTime();
        var end = to.ToUniversalTime();
        return await _db.Payments.AsNoTracking()
            .Where(p => (p.OccurredAt >= start && p.OccurredAt < end) || (p.RefundedAt >= start && p.RefundedAt < end))
            .ToListAsync(cancellationToken);
    }

    public async Task<IReadOnlyDictionary<Guid, TemplateUsage>> GetTemplateUsageAsync(IReadOnlyCollection<Guid> templateIds, CancellationToken cancellationToken = default)
    {
        if (templateIds.Count == 0) return new Dictionary<Guid, TemplateUsage>();

        // A built-in template is in use wherever a page or notebook names its enum value and no admin-made template.
        var builtIns = Enum.GetValues<Template>().ToDictionary(BuiltInTemplates.IdOf);
        var wanted = templateIds.Where(builtIns.ContainsKey).Select(id => builtIns[id]).ToList();
        var ids = templateIds.Select(id => (Guid?)id).ToList();

        var pages = await _db.Pages.AsNoTracking()
            .Where(p => ids.Contains(p.CustomTemplateId) || (p.CustomTemplateId == null && wanted.Contains(p.Template)))
            .GroupBy(p => new { p.CustomTemplateId, p.Template })
            .Select(g => new { g.Key.CustomTemplateId, g.Key.Template, Count = g.Count() })
            .ToListAsync(cancellationToken);
        var notebooks = await _db.Notebooks.AsNoTracking()
            .Where(n => ids.Contains(n.DefaultCustomTemplateId) || (n.DefaultCustomTemplateId == null && wanted.Contains(n.DefaultTemplate)))
            .GroupBy(n => new { n.DefaultCustomTemplateId, n.DefaultTemplate })
            .Select(g => new { g.Key.DefaultCustomTemplateId, g.Key.DefaultTemplate, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var pageCounts = pages.GroupBy(p => p.CustomTemplateId ?? BuiltInTemplates.IdOf(p.Template)).ToDictionary(g => g.Key, g => g.Sum(p => p.Count));
        var notebookCounts = notebooks.GroupBy(n => n.DefaultCustomTemplateId ?? BuiltInTemplates.IdOf(n.DefaultTemplate)).ToDictionary(g => g.Key, g => g.Sum(n => n.Count));
        return pageCounts.Keys.Union(notebookCounts.Keys).ToDictionary(id => id, id => new TemplateUsage(notebookCounts.GetValueOrDefault(id), pageCounts.GetValueOrDefault(id)));
    }

    public async Task<IReadOnlyList<AdminPaymentDto>> ListRecentPaymentsAsync(int take, CancellationToken cancellationToken = default)
    {
        var rows = await (from p in _db.Payments.AsNoTracking()
                          join s in _db.Subscriptions.AsNoTracking() on p.SubscriptionId equals s.Id
                          join u in _db.Users.AsNoTracking() on s.UserId equals u.Id
                          orderby p.OccurredAt descending
                          select new { Payment = p, u.Email })
            .Take(take)
            .ToListAsync(cancellationToken);

        return [.. rows.Select(r => AdminPaymentDto.From(r.Payment, r.Email?.Value))];
    }
}

using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary><see cref="IAdminAuditLog"/> over `admin_audit_log`. Written and read directly, since it is a log and not something with rules.</summary>
internal sealed class AdminAuditLog : IAdminAuditLog
{
    private readonly ApplicationDbContext _db;
    private readonly TimeProvider _clock;

    public AdminAuditLog(ApplicationDbContext db, TimeProvider clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task RecordAsync(Guid actorId, string action, string target, string? detail, CancellationToken cancellationToken = default)
    {
        _db.Add(new AuditLogRow { Id = Guid.NewGuid(), ActorId = actorId, Action = action, Target = target, Detail = detail, OccurredAt = _clock.GetUtcNow() });
        await _db.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<AuditEntryDto>> ListRecentAsync(string actionPrefix, int take, CancellationToken cancellationToken = default)
    {
        var rows = await _db.Set<AuditLogRow>().AsNoTracking()
            .Where(a => a.Action.StartsWith(actionPrefix))
            .OrderByDescending(a => a.OccurredAt)
            .Take(take)
            .ToListAsync(cancellationToken);

        // The email lives behind a value converter, so the actors are read as users and named here.
        var actorIds = rows.Select(r => r.ActorId).Distinct().ToList();
        var actors = await _db.Users.AsNoTracking().Where(u => actorIds.Contains(u.Id)).ToListAsync(cancellationToken);
        var names = actors.ToDictionary(u => u.Id, u => u.Email?.Value ?? u.Name);

        return [.. rows.Select(r => new AuditEntryDto(r.OccurredAt, names.GetValueOrDefault(r.ActorId), r.Action, r.Target, r.Detail))];
    }
}

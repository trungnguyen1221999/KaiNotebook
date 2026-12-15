namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// One AI use or scheduled task run, with when it happened, so the admin can chart usage by day. The counters in
/// <see cref="AiUsageRow"/> decide what a plan allows; this log is only for reporting. Only the usage store writes it, with SQL.
/// </summary>
public sealed class UsageEventRow
{
    public const string AiUse = "AiUse";
    public const string TaskRun = "TaskRun";

    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Kind { get; set; } = "";
    public DateTimeOffset OccurredAt { get; set; }
}

namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>How many AI uses a user has taken in one period. Only the usage store touches these rows, with atomic SQL.</summary>
public sealed class AiUsageRow
{
    public Guid UserId { get; set; }
    public DateTimeOffset PeriodStart { get; set; }
    public int Count { get; set; }
}

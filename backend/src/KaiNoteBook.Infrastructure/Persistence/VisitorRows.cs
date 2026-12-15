namespace KaiNoteBook.Infrastructure.Persistence;

/// <summary>
/// One visit to the site by one anonymous visitor: from their first page until 30 minutes without a sign of life. The visitor is only a
/// daily-rotating hash (see <c>IVisitorHasher</c>); no address or account is stored, only the place it maps to. Only the visitor store writes it.
/// </summary>
public sealed class VisitorSessionRow
{
    public Guid Id { get; set; }
    public string VisitorHash { get; set; } = "";
    public DateTimeOffset StartedAt { get; set; }
    public DateTimeOffset LastSeenAt { get; set; }
    public string? CountryCode { get; set; }
    public string? Country { get; set; }
    public string? City { get; set; }
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public string? ReferrerHost { get; set; }
    public string EntryPath { get; set; } = "";
    public string LastPath { get; set; } = "";
    public int PageViews { get; set; }
}

/// <summary>One page opened during a <see cref="VisitorSessionRow"/>. The path never holds an id or a query string.</summary>
public sealed class PageViewRow
{
    public Guid Id { get; set; }
    public Guid SessionId { get; set; }
    public string Path { get; set; } = "";
    public DateTimeOffset OccurredAt { get; set; }
}

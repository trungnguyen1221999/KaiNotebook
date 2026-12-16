using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Domain.Users.ValueObjects;
using MediatR;

namespace KaiNoteBook.Application.Queries.Admin;

/// <summary>
/// Platform-wide numbers for the admin Overview. <paramref name="From"/> and <paramref name="To"/> are the days to look at
/// (UTC, both included); leave them out for the last 30 days. A range is at most <see cref="MaxDays"/> days.
/// <paramref name="Compare"/> is what to compare it with: <see cref="ComparePrevious"/> (the default, the same number of days right before),
/// <see cref="CompareYear"/> (the same dates a year earlier) or <see cref="CompareNone"/>.
/// </summary>
public sealed record GetAdminOverviewQuery(DateOnly? From = null, DateOnly? To = null, string? Compare = null) : IRequest<AdminOverviewDto>
{
    public const int DefaultDays = 30;
    public const int MaxDays = 366;
    public const string ComparePrevious = "previous";
    public const string CompareYear = "year";
    public const string CompareNone = "none";
}

/// <summary>One page of users. <paramref name="PageSize"/> is capped at <see cref="MaxPageSize"/>.</summary>
public sealed record ListAdminUsersQuery(string? Search, AccountType? AccountType, Role? Role, string? Plan, string? Sort, int Page, int PageSize, bool SearchEmails = true) : IRequest<PagedDto<AdminUserRowDto>>
{
    public const int DefaultPageSize = 25;
    public const int MaxPageSize = 100;
}

/// <summary>One user in full, or null if there is no such user.</summary>
public sealed record GetAdminUserQuery(Guid UserId) : IRequest<AdminUserDto?>;

/// <summary>
/// Real revenue for the admin's Revenue page. The range and comparison work as in <see cref="GetAdminOverviewQuery"/> (same defaults, limits
/// and <c>Compare</c> values).
/// </summary>
public sealed record GetAdminRevenueQuery(DateOnly? From = null, DateOnly? To = null, string? Compare = null) : IRequest<AdminRevenueDto>;

public sealed record GetAdminSettingsQuery : IRequest<AdminSettingsDto>;

/// <summary>The latest admin actions (integrations changed, payments synced, plans given, roles changed, accounts deleted), newest first. At most <see cref="MaxTake"/>.</summary>
public sealed record GetAdminAuditQuery(int Take = GetAdminAuditQuery.DefaultTake) : IRequest<IReadOnlyList<AuditEntryDto>>
{
    public const int DefaultTake = 100;
    public const int MaxTake = 500;
}

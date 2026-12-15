using System.Runtime.CompilerServices;
using KaiNoteBook.Application.Billing;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Application.Scheduling;
using KaiNoteBook.Domain.Billing;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.UnitTests.TestDoubles;

/// <summary>Remembers what was said to users instead of sending it anywhere.</summary>
internal sealed class FakeUserNotifier : IUserNotifier
{
    public List<(Guid UserId, UserEventKind Kind, string Message, string? Path)> Sent { get; } = [];

    public Task NotifyAsync(Guid userId, UserEventKind kind, string message, string? path = null, CancellationToken cancellationToken = default)
    {
        Sent.Add((userId, kind, message, path));
        return Task.CompletedTask;
    }
}

/// <summary>Remembers what was said to the Live View instead of sending it anywhere.</summary>
internal sealed class FakeLiveNotifier : ILiveNotifier
{
    public int ChangedCount { get; private set; }

    public List<(LiveEventKind Kind, string Message)> Published { get; } = [];

    public void Changed() => ChangedCount++;

    public void Publish(LiveEventKind kind, string message)
    {
        Published.Add((kind, message));
        ChangedCount++;
    }
}

internal sealed class FakeRepository<T> : IRepository<T> where T : Entity
{
    private readonly List<T> _items;
    public FakeRepository(params T[] items) => _items = [.. items];

    public IReadOnlyList<T> Items => _items;

    public Task<T?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
        Task.FromResult(_items.FirstOrDefault(i => i.Id == id));

    public Task<T?> FirstOrDefaultAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
        Task.FromResult(_items.FirstOrDefault(Matching(specification)));

    public Task<IReadOnlyList<T>> ListAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
        Task.FromResult<IReadOnlyList<T>>([.. _items.Where(Matching(specification))]);

    private static Func<T, bool> Matching(ISpecification<T> specification) => specification.Criteria?.Compile() ?? (_ => true);

    public void Add(T entity) => _items.Add(entity);
    public void Remove(T entity) => _items.Remove(entity);
}

/// <summary>Remembers what was written to the admin audit log.</summary>
internal sealed class FakeAudit : IAdminAuditLog
{
    public List<(Guid Actor, string Action, string Target, string? Detail)> Entries { get; } = [];

    public Task RecordAsync(Guid actorId, string action, string target, string? detail, CancellationToken cancellationToken = default)
    {
        Entries.Add((actorId, action, target, detail));
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<AuditEntryDto>> ListRecentAsync(string actionPrefix, int take, CancellationToken cancellationToken = default) =>
        Task.FromResult<IReadOnlyList<AuditEntryDto>>([.. Entries.Select(e => new AuditEntryDto(DateTimeOffset.UnixEpoch, "admin@example.com", e.Action, e.Target, e.Detail))]);
}

internal sealed class FakeSpeechToText : ISpeechToTextService
{
    public bool IsConfigured { get; init; } = true;
    public string Transcript { get; init; } = "hello world";
    public string? LastLanguage { get; private set; }
    public int Calls { get; private set; }

    public Task<Result<string>> TranscribeAsync(ReadOnlyMemory<byte> wavAudio, string? language, CancellationToken cancellationToken = default)
    {
        Calls++;
        LastLanguage = language;
        return Task.FromResult(Result.Success(Transcript));
    }
}

internal sealed class FakeVoiceSessionTokens : IVoiceSessionTokenService
{
    public VoiceSessionTokenStatus Status { get; init; } = VoiceSessionTokenStatus.Valid;

    public string Issue(Guid userId, Guid notebookId, out DateTimeOffset expiresAt)
    {
        expiresAt = DateTimeOffset.UtcNow.AddHours(3);
        return "voice-token";
    }

    public VoiceSessionTokenStatus Validate(string? token, Guid userId, Guid notebookId) => Status;
}

internal sealed class FakeAiClient : IAiClient
{
    public bool IsConfigured { get; init; } = true;
    public Result<string> Reply { get; init; } = Result.Success("It means something.");

    /// <summary>What each model turn says, in order: a chat is one turn, a run with tools is a turn per step.</summary>
    public IReadOnlyList<IReadOnlyList<Result<AiStreamItem>>> Turns { get; init; } = [[Say("Hello "), Say("world")]];

    public AiCompletionRequest? LastRequest { get; private set; }
    public List<AiChatRequest> Chats { get; } = [];
    public AiChatRequest? LastChat => Chats.Count > 0 ? Chats[^1] : null;

    public static Result<AiStreamItem> Say(string text) => Result.Success<AiStreamItem>(new AiStreamItem.Text(text));

    public static Result<AiStreamItem> Calls(params AiToolCall[] calls) => Result.Success<AiStreamItem>(new AiStreamItem.ToolCalls(calls));

    public Task<Result<string>> CompleteAsync(AiCompletionRequest request, CancellationToken cancellationToken = default)
    {
        LastRequest = request;
        return Task.FromResult(Reply);
    }

    public async IAsyncEnumerable<Result<AiStreamItem>> StreamAsync(AiChatRequest request, [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        Chats.Add(request);
        var turn = Turns[Math.Min(Chats.Count - 1, Turns.Count - 1)];
        foreach (var piece in turn)
        {
            await Task.Yield();
            yield return piece;
        }
    }
}

internal sealed class FakeSearch : IWebSearchService, IVideoSearchService
{
    public bool IsConfigured { get; init; } = true;
    public Result<IReadOnlyList<SearchHit>> Result { get; init; } = Domain.Common.Result.Success<IReadOnlyList<SearchHit>>([]);
    public List<string> Queries { get; } = [];

    public Task<Result<IReadOnlyList<SearchHit>>> SearchAsync(string query, int maxResults, CancellationToken cancellationToken = default)
    {
        Queries.Add(query);
        return Task.FromResult(Result);
    }
}

internal sealed class RecordingEmailSender : IEmailSender
{
    public List<TaskRunEmail> TaskRuns { get; } = [];
    public bool Fail { get; init; }

    public Task SendNotebookInviteAsync(NotebookInviteEmail email, CancellationToken cancellationToken = default) => Task.CompletedTask;

    public Task SendTaskRunAsync(TaskRunEmail email, CancellationToken cancellationToken = default)
    {
        if (Fail) throw new InvalidOperationException("provider down");
        TaskRuns.Add(email);
        return Task.CompletedTask;
    }
}

internal sealed class FakeAiUsageStore : IAiUsageStore
{
    private readonly Dictionary<(Guid, DateTimeOffset), int> _used = [];

    public Task<bool> TryReserveAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default)
    {
        _used.TryGetValue((userId, periodStart), out var used);
        if (used >= limit) return Task.FromResult(false);
        _used[(userId, periodStart)] = used + 1;
        return Task.FromResult(true);
    }

    public Task ReleaseAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        if (_used.TryGetValue((userId, periodStart), out var used)) _used[(userId, periodStart)] = Math.Max(used - 1, 0);
        return Task.CompletedTask;
    }

    public Task<int> GetUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default) =>
        Task.FromResult(_used.TryGetValue((userId, periodStart), out var used) ? used : 0);

    private readonly Dictionary<(Guid, DateTimeOffset), int> _runs = [];

    public Task<bool> TryReserveTaskRunAsync(Guid userId, DateTimeOffset periodStart, int limit, CancellationToken cancellationToken = default)
    {
        _runs.TryGetValue((userId, periodStart), out var used);
        if (used >= limit) return Task.FromResult(false);
        _runs[(userId, periodStart)] = used + 1;
        return Task.FromResult(true);
    }

    public Task ReleaseTaskRunAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default)
    {
        if (_runs.TryGetValue((userId, periodStart), out var used)) _runs[(userId, periodStart)] = Math.Max(used - 1, 0);
        return Task.CompletedTask;
    }

    public Task<int> GetTaskRunsUsedAsync(Guid userId, DateTimeOffset periodStart, CancellationToken cancellationToken = default) =>
        Task.FromResult(_runs.TryGetValue((userId, periodStart), out var used) ? used : 0);

    public int TotalUsed => _used.Values.Sum();

    public int TotalTaskRuns => _runs.Values.Sum();

    /// <summary>What was written to the usage log without being counted (plans with no limit), minus what was forgotten.</summary>
    public List<UsageKind> Logged { get; } = [];

    public Task LogUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default)
    {
        Logged.Add(kind);
        return Task.CompletedTask;
    }

    public Task ForgetUseAsync(Guid userId, UsageKind kind, CancellationToken cancellationToken = default)
    {
        Logged.Remove(kind);
        return Task.CompletedTask;
    }
}

internal sealed class FakePaymentGateway : IPaymentGateway
{
    public bool IsConfigured { get; init; } = true;
    public bool IsTestMode { get; init; } = true;
    public bool Fails { get; init; }
    public List<Guid> CustomersCreatedFor { get; } = [];
    public List<string> CanceledSubscriptions { get; } = [];
    public Dictionary<string, CheckoutOutcome> Checkouts { get; } = [];

    /// <summary>What <see cref="ReadWebhookAsync"/> returns for a payload; a payload that isn't here fails verification.</summary>
    public Dictionary<string, PaymentNotice?> Webhooks { get; } = [];

    public Task<string> CreateCustomerAsync(Guid userId, string email, string? name, CancellationToken cancellationToken = default)
    {
        if (Fails) throw new InvalidOperationException("provider down");
        CustomersCreatedFor.Add(userId);
        return Task.FromResult($"cus_{userId:N}");
    }

    public Task<string> CreateCheckoutUrlAsync(string customerId, Guid userId, string successUrl, string cancelUrl, CancellationToken cancellationToken = default) =>
        Fails ? throw new InvalidOperationException("provider down") : Task.FromResult($"https://pay.test/checkout/{customerId}");

    public Task<string> CreatePortalUrlAsync(string customerId, string returnUrl, CancellationToken cancellationToken = default) =>
        Fails ? throw new InvalidOperationException("provider down") : Task.FromResult($"https://pay.test/portal/{customerId}");

    public Task<CheckoutOutcome?> GetCheckoutAsync(string checkoutId, CancellationToken cancellationToken = default) =>
        Task.FromResult(Checkouts.TryGetValue(checkoutId, out var outcome) ? outcome : null);

    public Task<PaymentNotice?> ReadWebhookAsync(string payload, string signature, CancellationToken cancellationToken = default) =>
        signature == "valid" && Webhooks.TryGetValue(payload, out var notice) ? Task.FromResult(notice) : throw new PaymentWebhookException("bad signature");

    public Task<CustomerSnapshot> GetCustomerSnapshotAsync(string customerId, CancellationToken cancellationToken = default)
    {
        if (Fails) throw new InvalidOperationException("provider down");
        return Task.FromResult(Snapshots.TryGetValue(customerId, out var snapshot) ? snapshot : throw new InvalidOperationException("unknown customer"));
    }

    /// <summary>What <see cref="GetCustomerSnapshotAsync"/> returns for a customer; one that isn't here fails like an unreachable provider.</summary>
    public Dictionary<string, CustomerSnapshot> Snapshots { get; } = [];

    public Task CancelSubscriptionAsync(string subscriptionId, CancellationToken cancellationToken = default)
    {
        if (Fails) throw new InvalidOperationException("provider down");
        CanceledSubscriptions.Add(subscriptionId);
        return Task.CompletedTask;
    }
}

internal static class TestEntitlements
{
    /// <summary>An entitlement service for <paramref name="user"/>, with whatever notebooks and tasks they already have.</summary>
    public static EntitlementService For(
        User user,
        FakeRepository<Notebook>? notebooks = null,
        FakeRepository<ScheduledTask>? tasks = null,
        FakeAiUsageStore? usage = null,
        TimeProvider? clock = null,
        PlanOptions? plans = null,
        SchedulerOptions? scheduler = null,
        FakeRepository<Subscription>? subscriptions = null,
        FakePaymentGateway? payments = null) =>
        new(new FakeRepository<User>(user), notebooks ?? new FakeRepository<Notebook>(), tasks ?? new FakeRepository<ScheduledTask>(), usage ?? new FakeAiUsageStore(), new PlanCatalog(plans ?? new PlanOptions()), scheduler ?? new SchedulerOptions(),
            subscriptions ?? new FakeRepository<Subscription>(), payments ?? new FakePaymentGateway(), clock ?? TimeProvider.System);

    public static User GoogleUser(string email = "owner@example.com") => User.CreateFromGoogle("google-" + Guid.NewGuid(), Email.Create(email), "Owner", null);
}

internal sealed class FakeUnitOfWork : IUnitOfWork
{
    public int Saves { get; private set; }

    public Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        Saves++;
        return Task.FromResult(0);
    }
}

internal sealed class FakeFileStorage : IFileStorage
{
    public Dictionary<string, StoredFileInfo> Files { get; } = [];
    public Dictionary<string, byte[]> Contents { get; } = [];
    public List<string> DeletedKeys { get; } = [];
    public List<string> DeletedPrefixes { get; } = [];
    public bool FailDeletes { get; init; }

    public Task<string> CreateUploadUrlAsync(string key, string contentType, CancellationToken cancellationToken = default) =>
        Task.FromResult($"https://storage.test/upload/{key}");

    public Task<string> CreateDownloadUrlAsync(string key, string? downloadName = null, CancellationToken cancellationToken = default) =>
        Task.FromResult($"https://storage.test/download/{key}");

    public Task<StoredFileInfo?> GetInfoAsync(string key, CancellationToken cancellationToken = default) =>
        Task.FromResult(Files.TryGetValue(key, out var info) ? info : null);

    public Task<byte[]?> ReadAsync(string key, CancellationToken cancellationToken = default) =>
        Task.FromResult(Contents.TryGetValue(key, out var bytes) ? bytes : null);

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        if (FailDeletes) throw new InvalidOperationException("storage down");
        DeletedKeys.Add(key);
        return Task.CompletedTask;
    }

    public Task DeleteByPrefixAsync(string prefix, CancellationToken cancellationToken = default)
    {
        if (FailDeletes) throw new InvalidOperationException("storage down");
        DeletedPrefixes.Add(prefix);
        return Task.CompletedTask;
    }
}

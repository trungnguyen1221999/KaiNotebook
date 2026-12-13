using System.Runtime.CompilerServices;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Common.Specifications;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Application.UnitTests.TestDoubles;

internal sealed class FakeRepository<T> : IRepository<T> where T : Entity
{
    private readonly List<T> _items;
    public FakeRepository(params T[] items) => _items = [.. items];

    public IReadOnlyList<T> Items => _items;

    public Task<T?> FindByIdAsync(Guid id, CancellationToken cancellationToken = default) =>
        Task.FromResult(_items.FirstOrDefault(i => i.Id == id));

    public Task<T?> FirstOrDefaultAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
        Task.FromResult(_items.FirstOrDefault(specification.Criteria!.Compile()));

    public Task<IReadOnlyList<T>> ListAsync(ISpecification<T> specification, CancellationToken cancellationToken = default) =>
        Task.FromResult<IReadOnlyList<T>>([.. _items.Where(specification.Criteria!.Compile())]);

    public void Add(T entity) => _items.Add(entity);
    public void Remove(T entity) => _items.Remove(entity);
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
    public List<string> DeletedKeys { get; } = [];
    public List<string> DeletedPrefixes { get; } = [];
    public bool FailDeletes { get; init; }

    public Task<string> CreateUploadUrlAsync(string key, string contentType, CancellationToken cancellationToken = default) =>
        Task.FromResult($"https://storage.test/upload/{key}");

    public Task<string> CreateDownloadUrlAsync(string key, string? downloadName = null, CancellationToken cancellationToken = default) =>
        Task.FromResult($"https://storage.test/download/{key}");

    public Task<StoredFileInfo?> GetInfoAsync(string key, CancellationToken cancellationToken = default) =>
        Task.FromResult(Files.TryGetValue(key, out var info) ? info : null);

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

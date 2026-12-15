using System.Text.Json.Serialization;
using System.Threading.Channels;
using KaiNoteBook.Api.Authentication;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Admin;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace KaiNoteBook.Api.Realtime;

public static class RealtimePaths
{
    /// <summary>Every hub lives under this path. A request under it may carry a realtime ticket in place of a login token.</summary>
    public const string Prefix = "/hubs";
}

/// <summary>
/// The Live View's connection (SignalR). An admin's browser joins the <see cref="Group"/> group and is sent the numbers as soon as
/// they change, instead of asking again and again. Only an admin may connect (checked in the database when the connection opens).
/// The server sends; the browser never calls anything on it.
/// </summary>
[Authorize(Policy = AuthorizationPolicies.Admin)]
public sealed class LiveViewHub : Hub
{
    public const string Path = "/hubs/live";

    /// <summary>The connections that should receive every update.</summary>
    public const string Group = "live";

    /// <summary>The client-side method that receives a <c>LiveViewDto</c>.</summary>
    public const string SnapshotMethod = "live";

    /// <summary>The client-side method that receives one <c>LiveEventDto</c> for the activity feed.</summary>
    public const string ActivityMethod = "activity";

    /// <summary>The client-side method that receives the recent <c>LiveEventDto</c>s (newest first) when a connection opens.</summary>
    public const string HistoryMethod = "history";

    private readonly ISender _sender;
    private readonly LiveViewConnections _connections;
    private readonly LiveViewNotifier _notifier;
    private readonly ILogger<LiveViewHub> _logger;

    public LiveViewHub(ISender sender, LiveViewConnections connections, LiveViewNotifier notifier, ILogger<LiveViewHub> logger)
    {
        _sender = sender;
        _connections = connections;
        _notifier = notifier;
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        _connections.Opened();

        // This never throws: when it does, SignalR skips OnDisconnectedAsync, and the count of watchers would stay one too high for
        // good. A connection that is already gone (the page was closed or reloaded while this ran) is simply left to disconnect.
        try
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, Group, Context.ConnectionAborted);
            await Clients.Caller.SendAsync(HistoryMethod, _notifier.Recent(), Context.ConnectionAborted);
            // The first picture straight away, so the page is right before the next change.
            await Clients.Caller.SendAsync(SnapshotMethod, await _sender.Send(new GetLiveViewQuery(), Context.ConnectionAborted), Context.ConnectionAborted);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The next broadcast will bring it.
            _logger.LogWarning(ex, "Could not set up the Live View connection completely");
        }
        catch (OperationCanceledException)
        {
            // The connection was closed before it finished opening.
        }

        await base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        _connections.Closed();
        return base.OnDisconnectedAsync(exception);
    }
}

/// <summary>How many admins have the Live View open, so nothing is read or sent when nobody is looking.</summary>
public sealed class LiveViewConnections
{
    private int _count;

    public int Count => Volatile.Read(ref _count);

    public void Opened() => Interlocked.Increment(ref _count);

    public void Closed() => Interlocked.Decrement(ref _count);
}

/// <summary>
/// <see cref="ILiveNotifier"/>: remembers that something changed (once is enough, however many times it is said) and keeps the latest feed
/// lines, for the broadcaster to send and for a connection that has just opened to catch up on.
/// </summary>
public sealed class LiveViewNotifier : ILiveNotifier
{
    /// <summary>How many feed lines are remembered for someone who opens the page.</summary>
    public const int KeepEvents = 20;

    private readonly TimeProvider _clock;
    private readonly Channel<bool> _changed = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
    private readonly Channel<LiveEventDto> _events = Channel.CreateBounded<LiveEventDto>(new BoundedChannelOptions(100) { FullMode = BoundedChannelFullMode.DropOldest });
    private readonly Queue<LiveEventDto> _recent = new();
    private readonly object _gate = new();

    public LiveViewNotifier(TimeProvider clock)
    {
        _clock = clock;
    }

    public ChannelReader<LiveEventDto> Events => _events.Reader;

    public void Changed() => _changed.Writer.TryWrite(true);

    public void Publish(LiveEventKind kind, string message)
    {
        var line = new LiveEventDto(_clock.GetUtcNow(), kind, message);
        lock (_gate)
        {
            _recent.Enqueue(line);
            while (_recent.Count > KeepEvents) _recent.Dequeue();
        }

        _events.Writer.TryWrite(line);
        Changed();
    }

    /// <summary>The remembered feed lines, newest first.</summary>
    public IReadOnlyList<LiveEventDto> Recent()
    {
        lock (_gate) return [.. _recent.Reverse()];
    }

    /// <summary>Returns when something changed, or after <paramref name="timeout"/>, whichever comes first.</summary>
    public async Task WaitAsync(TimeSpan timeout, CancellationToken cancellationToken)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(timeout);
        try
        {
            await _changed.Reader.ReadAsync(limit.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // The time was up with nothing new; the caller refreshes anyway.
        }
    }
}

/// <summary>
/// Sends the Live View's numbers to the admins who have it open: right after a visit is counted (at most once a second, so a burst
/// is one update) and at least every 10 seconds, which also moves the minute bars and ages out visitors who left. With nobody
/// connected it does nothing. Each instance sends to its own connections; between instances the 10-second refresh keeps them level.
/// </summary>
public sealed class LiveViewBroadcaster : BackgroundService
{
    private static readonly TimeSpan Refresh = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan LeastBetweenSends = TimeSpan.FromSeconds(1);

    private readonly LiveViewNotifier _notifier;
    private readonly LiveViewConnections _connections;
    private readonly IHubContext<LiveViewHub> _hub;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<LiveViewBroadcaster> _logger;

    public LiveViewBroadcaster(LiveViewNotifier notifier, LiveViewConnections connections, IHubContext<LiveViewHub> hub, IServiceScopeFactory scopes, ILogger<LiveViewBroadcaster> logger)
    {
        _notifier = notifier;
        _connections = connections;
        _hub = hub;
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.WhenAll(SendNumbersAsync(stoppingToken), SendFeedAsync(stoppingToken));
        }
        catch (OperationCanceledException)
        {
            // Stopping.
        }
    }

    /// <summary>The numbers: after a change (at most once a second) and at least every 10 seconds.</summary>
    private async Task SendNumbersAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            await _notifier.WaitAsync(Refresh, stoppingToken);
            if (_connections.Count == 0) continue;

            await SendAsync(stoppingToken);
            await Task.Delay(LeastBetweenSends, stoppingToken);
        }
    }

    /// <summary>The feed: each line goes out as it happens.</summary>
    private async Task SendFeedAsync(CancellationToken stoppingToken)
    {
        await foreach (var line in _notifier.Events.ReadAllAsync(stoppingToken))
        {
            if (_connections.Count == 0) continue;

            try
            {
                await _hub.Clients.Group(LiveViewHub.Group).SendAsync(LiveViewHub.ActivityMethod, line, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogWarning(ex, "Could not send a Live View activity line");
            }
        }
    }

    private async Task SendAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = _scopes.CreateScope();
            var snapshot = await scope.ServiceProvider.GetRequiredService<ISender>().Send(new GetLiveViewQuery(), cancellationToken);
            await _hub.Clients.Group(LiveViewHub.Group).SendAsync(LiveViewHub.SnapshotMethod, snapshot, cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The database being away for a moment must not stop the broadcasts; the next one tries again.
            _logger.LogWarning(ex, "Could not send the Live View update");
        }
    }
}

public static class RealtimeExtensions
{
    public static IServiceCollection AddRealtime(this IServiceCollection services)
    {
        // Enums go out as their names ("Signup"), like everywhere else in the API.
        services.AddSignalR().AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
        services.AddSingleton<IUserNotifier, UserNotifier>();
        services.AddSingleton<LiveViewConnections>();
        services.AddSingleton<LiveViewNotifier>();
        services.AddSingleton<ILiveNotifier>(provider => provider.GetRequiredService<LiveViewNotifier>());
        services.AddHostedService<LiveViewBroadcaster>();
        return services;
    }
}

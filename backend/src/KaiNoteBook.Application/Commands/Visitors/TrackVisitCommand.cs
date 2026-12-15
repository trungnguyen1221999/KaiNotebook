using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Visitors;
using MediatR;

namespace KaiNoteBook.Application.Commands.Visitors;

/// <summary>
/// A page view (or, with <paramref name="Heartbeat"/>, a sign that the visitor is still there) reported by the site's tracker.
/// <paramref name="IpAddress"/> and <paramref name="UserAgent"/> are used to make an anonymous id and a place and are not kept.
/// </summary>
public sealed record TrackVisitCommand(string? Path, string? Referrer, bool Heartbeat, string? IpAddress, string? UserAgent, string? OwnHost) : IRequest;

public sealed class TrackVisitCommandHandler : IRequestHandler<TrackVisitCommand>
{
    private readonly IVisitorStore _store;
    private readonly IVisitorHasher _hasher;
    private readonly IGeoLocator _geo;
    private readonly ILiveNotifier _live;
    private readonly TimeProvider _clock;

    public TrackVisitCommandHandler(IVisitorStore store, IVisitorHasher hasher, IGeoLocator geo, ILiveNotifier live, TimeProvider clock)
    {
        _store = store;
        _hasher = hasher;
        _geo = geo;
        _live = live;
        _clock = clock;
    }

    public async Task Handle(TrackVisitCommand request, CancellationToken cancellationToken)
    {
        // Counting visits is best effort: robots, the admin area and anything odd are quietly left out, and the caller is never told why.
        if (VisitorRules.IsBot(request.UserAgent) || string.IsNullOrWhiteSpace(request.IpAddress)) return;
        var path = VisitorRules.NormalizePath(request.Path);
        if (path is null) return;

        var now = _clock.GetUtcNow();
        var visit = new VisitRecord(
            _hasher.Hash(request.IpAddress, request.UserAgent!, now),
            now,
            path,
            VisitorRules.ReferrerHost(request.Referrer, request.OwnHost),
            request.Heartbeat);

        var outcome = await _store.RecordAsync(visit, token => _geo.LocateAsync(request.IpAddress, token), cancellationToken);

        // Whoever is watching the Live View gets it at once: a line in the feed for a new visit, new numbers for any counted page.
        if (outcome.StartedVisit) _live.Publish(LiveEventKind.Visit, outcome.Geo is { } place ? $"New visitor from {Where(place)}" : "New visitor");
        else _live.Changed();
    }

    private static string Where(GeoLocation place) => place.City is { Length: > 0 } city ? $"{city}, {place.Country}" : place.Country;
}

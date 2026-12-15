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
    private readonly TimeProvider _clock;

    public TrackVisitCommandHandler(IVisitorStore store, IVisitorHasher hasher, IGeoLocator geo, TimeProvider clock)
    {
        _store = store;
        _hasher = hasher;
        _geo = geo;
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

        await _store.RecordAsync(visit, token => _geo.LocateAsync(request.IpAddress, token), cancellationToken);
    }
}

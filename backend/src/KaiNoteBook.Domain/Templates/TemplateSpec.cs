using System.Text.Json.Serialization;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Templates;

/// <summary>
/// What an admin-made page template looks like and where the AI may write on it: a background colour, the parts drawn over it (later ones on top)
/// and the writing areas ("sections"). Plain data the page draws, never markup or script. A value object made through <see cref="Create"/>.
/// </summary>
public sealed record TemplateSpec
{
    /// <summary>The page's size, in pixels, which every part is placed in.</summary>
    public const double PageWidth = 816;
    public const double PageHeight = 1056;

    public const int MaxLayers = 100;
    public const int MaxZones = 12;
    public const int MaxGuidanceLength = 800;

    /// <summary>The page colour, as <c>#rrggbb</c>.</summary>
    public string Background { get; }

    /// <summary>The parts, first drawn first.</summary>
    public IReadOnlyList<TemplateLayer> Layers { get; }

    /// <summary>The writing areas, in reading order. Empty for a page the AI treats as blank.</summary>
    public IReadOnlyList<TemplateZone> Zones { get; }

    /// <summary>The section a top-level "#" title is written into, or null (then the first line-like section is used).</summary>
    public string? TitleZone { get; }

    /// <summary>A note to the AI on how to shape notes for this paper; empty to have one made from the sections.</summary>
    public string? Guidance { get; }

    /// <summary>The sections text goes to when no heading names one, in order; empty means every writing area, in order.</summary>
    public IReadOnlyList<string> DefaultZones { get; }

    // Private: every TemplateSpec must go through Create. The JSON a template is stored as reads back through this constructor, and a
    // template saved before there were sections has none of the last four.
    [JsonConstructor]
    private TemplateSpec(string background, IReadOnlyList<TemplateLayer> layers, IReadOnlyList<TemplateZone>? zones, string? titleZone, string? guidance, IReadOnlyList<string>? defaultZones)
    {
        Background = background;
        Layers = layers;
        Zones = zones ?? [];
        TitleZone = titleZone;
        Guidance = guidance;
        DefaultZones = defaultZones ?? [];
    }

    public static TemplateSpec Create(
        string background, IEnumerable<TemplateLayer> layers, IEnumerable<TemplateZone>? zones = null, string? titleZone = null, string? guidance = null,
        IEnumerable<string>? defaultZones = null)
    {
        var color = TemplateLayer.NormalizeColor(background) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        var list = layers.ToList();
        if (list.Count > MaxLayers) throw new DomainException(TemplateErrors.TooManyLayers(MaxLayers));

        var areas = (zones ?? []).ToList();
        if (areas.Count > MaxZones) throw new DomainException(TemplateErrors.TooManyZones(MaxZones));
        if (areas.Select(z => z.Id).Distinct().Count() != areas.Count) throw new DomainException(TemplateErrors.ZoneIdDuplicate);

        titleZone = string.IsNullOrWhiteSpace(titleZone) ? null : titleZone.Trim();
        if (titleZone is not null && areas.All(z => z.Id != titleZone)) throw new DomainException(TemplateErrors.TitleZoneUnknown);

        var keys = list.Where(l => l.Key is not null).Select(l => l.Key!).ToHashSet();
        if (list.Any(l => l.Kind == TemplateLayerKind.Connector && (!keys.Contains(l.From!) || !keys.Contains(l.To!)))) throw new DomainException(TemplateErrors.ConnectorKeysInvalid);

        guidance = string.IsNullOrWhiteSpace(guidance) ? null : guidance.Trim();
        if (guidance is not null && (guidance.Length > MaxGuidanceLength || guidance.Any(c => char.IsControl(c) && c != '\n'))) throw new DomainException(TemplateErrors.GuidanceInvalid);

        var defaults = (defaultZones ?? []).Select(d => d?.Trim() ?? "").Where(d => d.Length > 0).Distinct().ToList();
        if (defaults.Any(d => areas.All(z => z.Id != d))) throw new DomainException(TemplateErrors.TitleZoneUnknown);

        return new TemplateSpec(color, list, areas, titleZone, guidance, defaults);
    }

    /// <summary>A plain white page: what a new template starts from.</summary>
    public static TemplateSpec Blank => new("#ffffff", [], [], null, null, []);

    /// <summary>Two specs are the same when they draw and behave the same (a record compares its lists by reference, so the items are compared one by one).</summary>
    public bool Equals(TemplateSpec? other) =>
        other is not null && Background == other.Background && TitleZone == other.TitleZone && Guidance == other.Guidance
        && Layers.SequenceEqual(other.Layers) && Zones.SequenceEqual(other.Zones) && DefaultZones.SequenceEqual(other.DefaultZones);

    public override int GetHashCode() => HashCode.Combine(Background, Layers.Count, Zones.Count, Layers.FirstOrDefault());
}

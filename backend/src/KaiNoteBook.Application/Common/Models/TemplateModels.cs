using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.Common.Models;

/// <summary>One part of a template as it travels to and from the API; the domain checks it (see <see cref="TemplateLayer.Create"/>).</summary>
public sealed record TemplateLayerDto(
    TemplateLayerKind Kind,
    double X,
    double Y,
    double Width,
    double Height,
    string Color,
    string? Fill,
    double Spacing,
    double Thickness,
    double Radius,
    string? Text,
    int FontSize,
    bool Bold,
    TemplateTextAlign Align,
    double Opacity,
    string? Key = null,
    bool Dashed = false,
    double Rotation = 0,
    double Tracking = 0,
    bool Uppercase = false,
    bool Mono = false,
    bool Shadow = false,
    string? From = null,
    string? To = null,
    bool Movable = false)
{
    public static TemplateLayerDto Of(TemplateLayer layer) => new(
        layer.Kind, layer.X, layer.Y, layer.Width, layer.Height, layer.Color, layer.Fill, layer.Spacing, layer.Thickness, layer.Radius,
        layer.Text, layer.FontSize, layer.Bold, layer.Align, layer.Opacity, layer.Key, layer.Dashed, layer.Rotation, layer.Tracking, layer.Uppercase,
        layer.Mono, layer.Shadow, layer.From, layer.To, layer.Movable);

    /// <summary>Throws a <see cref="KaiNoteBook.Domain.Common.DomainException"/> with a readable message when something is out of range.</summary>
    public TemplateLayer ToDomain() => TemplateLayer.Create(
        Kind, X, Y, Width, Height, Color, Fill, Spacing, Thickness, Radius, Text, FontSize, Bold, Align, Opacity, Key, Dashed, Rotation, Tracking,
        Uppercase, Mono, Shadow, From, To, Movable);
}

/// <summary>One box of a writing area made of separate boxes, as it travels to and from the API.</summary>
public sealed record TemplateSpotDto(string Key, double X, double Y, double Width, double Height, string? Follows)
{
    public static TemplateSpotDto Of(TemplateSpot spot) => new(spot.Key, spot.X, spot.Y, spot.Width, spot.Height, spot.Follows);

    public TemplateSpot ToDomain() => TemplateSpot.Create(Key, X, Y, Width, Height, Follows);
}

/// <summary>One printed column of a table, as it travels to and from the API.</summary>
public sealed record TemplateColumnDto(string Key, double X, double Width)
{
    public static TemplateColumnDto Of(TemplateColumn column) => new(column.Key, column.X, column.Width);

    public TemplateColumn ToDomain() => TemplateColumn.Create(Key, X, Width);
}

/// <summary>One writing area of a template as it travels to and from the API; the domain checks it (see <see cref="TemplateZone.Create"/>).</summary>
public sealed record TemplateZoneDto(
    string Id,
    string Label,
    IReadOnlyList<string>? Aliases,
    string Purpose,
    ZoneKind Kind,
    ZoneSit Sit,
    double X,
    double Y,
    double Width,
    double Height,
    int Count,
    int Columns,
    double Gap,
    double Rule,
    double Inset,
    double Top,
    ZoneMarker Marker,
    ZoneKeys Keys,
    int FirstKey,
    ZoneTextSize MaxSize,
    bool Center,
    bool Guides,
    string Color,
    double Opacity,
    string? Accent = null,
    bool Inverse = false,
    bool Placeholder = false,
    IReadOnlyList<string>? Accepts = null,
    IReadOnlyList<TemplateColumnDto>? TableColumns = null,
    IReadOnlyList<TemplateSpotDto>? Spots = null)
{
    public static TemplateZoneDto Of(TemplateZone zone) => new(
        zone.Id, zone.Label, zone.Aliases, zone.Purpose, zone.Kind, zone.Sit, zone.X, zone.Y, zone.Width, zone.Height, zone.Count, zone.Columns, zone.Gap,
        zone.Rule, zone.Inset, zone.Top, zone.Marker, zone.Keys, zone.FirstKey, zone.MaxSize, zone.Center, zone.Guides, zone.Color, zone.Opacity, zone.Accent,
        zone.Inverse, zone.Placeholder, zone.Accepts, [.. zone.TableColumns.Select(TemplateColumnDto.Of)], [.. zone.Spots.Select(TemplateSpotDto.Of)]);

    /// <summary>Throws a <see cref="KaiNoteBook.Domain.Common.DomainException"/> with a readable message when something is out of range.</summary>
    public TemplateZone ToDomain() => TemplateZone.Create(
        Id, Label, Purpose, Kind, X, Y, Width, Height, Sit, Aliases, Count, Columns, Gap, Rule, Inset, Top, Marker, Keys, FirstKey, MaxSize, Center, Guides, Color,
        Opacity, Accent, Inverse, Placeholder, Accepts, (TableColumns ?? []).Select(c => c.ToDomain()), (Spots ?? []).Select(s => s.ToDomain()));
}

/// <summary>What a template looks like and where text may be written on it: the page colour, the parts drawn over it (first drawn first) and the writing areas.</summary>
public sealed record TemplateSpecDto(
    string Background,
    IReadOnlyList<TemplateLayerDto> Layers,
    IReadOnlyList<TemplateZoneDto>? Zones = null,
    string? TitleZone = null,
    string? Guidance = null,
    IReadOnlyList<string>? DefaultZones = null)
{
    public static TemplateSpecDto From(TemplateSpec spec) =>
        new(spec.Background, [.. spec.Layers.Select(TemplateLayerDto.Of)], [.. spec.Zones.Select(TemplateZoneDto.Of)], spec.TitleZone, spec.Guidance, spec.DefaultZones);

    public TemplateSpec ToDomain() =>
        TemplateSpec.Create(Background, (Layers ?? []).Select(l => l.ToDomain()), (Zones ?? []).Select(z => z.ToDomain()), TitleZone, Guidance, DefaultZones);
}

/// <summary>A template as the page needs it to draw it. <paramref name="BuiltInKey"/> is set for the templates the app started with.</summary>
public sealed record CustomTemplateDto(Guid Id, string Name, string Description, string Category, string Emoji, int Version, bool Published, TemplateSpecDto Spec, string? BuiltInKey = null)
{
    public static CustomTemplateDto From(CustomTemplate template) =>
        new(template.Id, template.Name, template.Description, template.Category, template.Emoji, template.Version, template.Published, TemplateSpecDto.From(template.Spec), template.BuiltInKey);
}

/// <summary>How much a template is in use: notebooks that start new pages with it and pages that use it.</summary>
public sealed record TemplateUsage(int Notebooks, int Pages)
{
    public bool InUse => Notebooks > 0 || Pages > 0;
}

/// <summary>A template as the admin sees it: the template and where it is used.</summary>
public sealed record AdminTemplateDto(CustomTemplateDto Template, TemplateUsage Usage, DateTimeOffset UpdatedAt);

/// <summary>What an admin sends to make or change a template.</summary>
public sealed record TemplateInput(string Name, string? Description, string Category, string Emoji, TemplateSpecDto Spec);

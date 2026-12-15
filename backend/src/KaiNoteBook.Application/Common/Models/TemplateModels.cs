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
    double Opacity)
{
    public static TemplateLayerDto From(TemplateLayer layer) => new(
        layer.Kind, layer.X, layer.Y, layer.Width, layer.Height, layer.Color, layer.Fill, layer.Spacing, layer.Thickness, layer.Radius,
        layer.Text, layer.FontSize, layer.Bold, layer.Align, layer.Opacity);

    /// <summary>Throws a <see cref="KaiNoteBook.Domain.Common.DomainException"/> with a readable message when something is out of range.</summary>
    public TemplateLayer ToDomain() =>
        TemplateLayer.Create(Kind, X, Y, Width, Height, Color, Fill, Spacing, Thickness, Radius, Text, FontSize, Bold, Align, Opacity);
}

/// <summary>What a template looks like: the page colour and the parts drawn over it, first drawn first.</summary>
public sealed record TemplateSpecDto(string Background, IReadOnlyList<TemplateLayerDto> Layers)
{
    public static TemplateSpecDto From(TemplateSpec spec) => new(spec.Background, [.. spec.Layers.Select(TemplateLayerDto.From)]);

    public TemplateSpec ToDomain() => TemplateSpec.Create(Background, (Layers ?? []).Select(l => l.ToDomain()));
}

/// <summary>An admin-made template as the page needs it to draw it.</summary>
public sealed record CustomTemplateDto(Guid Id, string Name, string Description, string Category, string Emoji, int Version, bool Published, TemplateSpecDto Spec)
{
    public static CustomTemplateDto From(CustomTemplate template) =>
        new(template.Id, template.Name, template.Description, template.Category, template.Emoji, template.Version, template.Published, TemplateSpecDto.From(template.Spec));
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

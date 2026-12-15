using System.Text.Json.Serialization;
using KaiNoteBook.Domain.Common;

namespace KaiNoteBook.Domain.Templates;

/// <summary>
/// What an admin-made page template looks like: a background colour and the parts drawn over it, in order (later ones on top). Plain data the
/// page draws, never markup or script. A value object made through <see cref="Create"/>.
/// </summary>
public sealed record TemplateSpec
{
    /// <summary>The page's size, in pixels, which every part is placed in.</summary>
    public const double PageWidth = 816;
    public const double PageHeight = 1056;

    public const int MaxLayers = 60;

    /// <summary>The page colour, as <c>#rrggbb</c>.</summary>
    public string Background { get; }

    /// <summary>The parts, first drawn first.</summary>
    public IReadOnlyList<TemplateLayer> Layers { get; }

    // Private: every TemplateSpec must go through Create. The JSON a template is stored as reads back through this constructor.
    [JsonConstructor]
    private TemplateSpec(string background, IReadOnlyList<TemplateLayer> layers)
    {
        Background = background;
        Layers = layers;
    }

    public static TemplateSpec Create(string background, IEnumerable<TemplateLayer> layers)
    {
        var color = TemplateLayer.NormalizeColor(background) ?? throw new DomainException(TemplateErrors.ColorInvalid);
        var list = layers.ToList();
        if (list.Count > MaxLayers) throw new DomainException(TemplateErrors.TooManyLayers(MaxLayers));

        return new TemplateSpec(color, list);
    }

    /// <summary>A plain white page: what a new template starts from.</summary>
    public static TemplateSpec Blank => new("#ffffff", []);

    /// <summary>Two specs are the same when they draw the same page (a record compares its list by reference, so the parts are compared one by one).</summary>
    public bool Equals(TemplateSpec? other) => other is not null && Background == other.Background && Layers.SequenceEqual(other.Layers);

    public override int GetHashCode() => HashCode.Combine(Background, Layers.Count, Layers.FirstOrDefault());
}

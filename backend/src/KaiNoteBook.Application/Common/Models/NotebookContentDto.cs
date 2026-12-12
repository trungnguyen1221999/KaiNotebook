using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.Common.Models;

public sealed record PageDto(Guid Id, int Position, Template Template, IReadOnlyDictionary<string, TemplateSlot> Slots)
{
    public static PageDto FromEntity(Page page) => new(page.Id, page.Position, page.Template, new Dictionary<string, TemplateSlot>(page.Slots));
}

public sealed record ElementDto(Guid Id, Guid PageId, string Type, double X, double Y, double Width, double Height, int ZIndex, string DataJson)
{
    public static ElementDto FromEntity(Guid pageId, Element element) =>
        new(element.Id, pageId, element.Type, element.X, element.Y, element.Width, element.Height, element.ZIndex, element.DataJson);
}

/// <summary>A notebook's pages and elements, flattened — the shape the canvas/workspace needs.</summary>
public sealed record NotebookContentDto(IReadOnlyList<PageDto> Pages, IReadOnlyList<ElementDto> Elements)
{
    public static NotebookContentDto FromEntities(IReadOnlyList<Page> pages) => new(
        [.. pages.Select(PageDto.FromEntity)],
        [.. pages.SelectMany(p => p.Elements.Select(e => ElementDto.FromEntity(p.Id, e)))]);
}

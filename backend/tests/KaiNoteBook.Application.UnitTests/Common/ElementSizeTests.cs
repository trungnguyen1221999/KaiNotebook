using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Common;

public class ElementSizeTests
{
    private static Page NewPage() => Notebook.Create(Guid.NewGuid(), "Notes", TemplateChoice.BuiltIn(Template.Blank)).AddPage(0);

    [Theory]
    [InlineData(-120, -60)]
    [InlineData(-120, 60)]
    [InlineData(200, 0)]
    [InlineData(0, 90)]
    public void A_line_or_an_arrow_can_point_any_way_because_its_size_is_a_vector(double w, double h)
    {
        var element = NewPage().AddElement("shape", 10, 10, w, h, 1, """{"kind":"arrow"}""");

        Assert.Equal(w, element.Width);
        Assert.Equal(h, element.Height);
    }

    [Theory]
    [InlineData("shape", 0, 0)]
    [InlineData("text", -10, 40)]
    [InlineData("text", 100, 0)]
    [InlineData("shape", double.NaN, 10)]
    public void Anything_else_needs_a_real_size_and_a_line_has_to_go_somewhere(string type, double w, double h)
    {
        Assert.Throws<DomainException>(() => NewPage().AddElement(type, 10, 10, w, h, 1, "{}"));
    }
}

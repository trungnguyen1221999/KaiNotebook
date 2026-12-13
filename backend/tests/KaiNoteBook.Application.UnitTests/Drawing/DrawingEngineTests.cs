using System.Text.Json.Nodes;
using KaiNoteBook.Application.Drawing;

namespace KaiNoteBook.Application.UnitTests.Drawing;

public class DrawingEngineTests
{
    private static JsonNode Cycle() => JsonNode.Parse("""
        {"title":"Web app life cycle","layout":"cycle",
         "nodes":[{"id":"a","label":"Plan"},{"id":"b","label":"Build"},{"id":"c","label":"Test"},{"id":"d","label":"Deploy"}],
         "edges":[{"from":"a","to":"b"},{"from":"b","to":"c"},{"from":"c","to":"d"},{"from":"d","to":"a"}]}
        """)!;

    [Fact]
    public void A_diagram_is_drawn_as_pen_strokes_and_labels_the_same_way_every_time()
    {
        var first = DrawingEngine.Diagram(Cycle(), "seed-1");
        var again = DrawingEngine.Diagram(Cycle(), "seed-1");
        var other = DrawingEngine.Diagram(Cycle(), "seed-2");

        Assert.NotNull(first);
        var elements = first!.Variants[0];
        Assert.Contains(elements, e => e.Type == "ink" && e.Data["points"] is JsonArray { Count: > 0 });
        Assert.Contains(elements, e => e.Type == "text" && (string?)e.Data["text"] == "Web app life cycle");
        Assert.Contains(elements, e => e.Type == "text" && (string?)e.Data["text"] == "Deploy");
        Assert.All(elements, e => Assert.True(e.Width >= 0 && e.Height >= 0));
        // The same seed gives the same ids and strokes; another seed wobbles differently.
        Assert.Equal(elements.Select(e => e.Id), again!.Variants[0].Select(e => e.Id));
        Assert.Equal(elements.Select(e => e.Data.ToJsonString()), again.Variants[0].Select(e => e.Data.ToJsonString()));
        Assert.NotEqual(elements.Select(e => e.Data.ToJsonString()), other!.Variants[0].Select(e => e.Data.ToJsonString()));
    }

    [Fact]
    public void An_illustration_and_a_sketchnote_are_drawn_too()
    {
        var illustration = DrawingEngine.Illustration(JsonNode.Parse("""
            {"title":"A cell","strokes":[{"d":"M 100 100 C 100 40 300 40 300 100 C 300 160 100 160 100 100 Z","color":"emerald","fill":0.3}],
             "labels":[{"text":"Nucleus","x":200,"y":100}]}
            """)!, "seed-1");
        var sketchnote = DrawingEngine.Sketchnote(JsonNode.Parse("""
            {"title":"Web basics","sections":[
              {"heading":"Browser","text":"Shows pages.","points":["Requests","Renders"]},
              {"heading":"Server","text":"Sends pages.","callout":"Stateless is easier"}],
             "takeaway":"Two sides, one web"}
            """)!, "seed-1");

        Assert.NotNull(illustration);
        Assert.Contains(illustration!.Variants[0], e => e.Type == "text" && (string?)e.Data["text"] == "Nucleus");
        Assert.NotNull(sketchnote);
        Assert.True(sketchnote!.Count >= 2);
        Assert.All(sketchnote.SelectMany(r => r), e => Assert.NotEqual(Guid.Empty, e.Id));
    }

    [Theory]
    [InlineData("""{"nodes":[]}""")]
    [InlineData("""{"nodes":"nope"}""")]
    [InlineData("""[]""")]
    public void A_spec_with_nothing_to_draw_is_refused(string raw) =>
        Assert.Null(DrawingEngine.Diagram(JsonNode.Parse(raw)!, "seed"));
}

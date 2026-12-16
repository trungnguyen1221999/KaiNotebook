using System.Text.Json;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.UnitTests.Templates;

public class TemplateZoneTests
{
    private static readonly Guid Admin = Guid.NewGuid();

    private static TemplateZone Notes(string id = "notes") => TemplateZone.Create(id, "Notes", "free notes", ZoneKind.Flow, 60, 400, 700, 500, rule: 32);

    private static TemplateZone Hours() =>
        TemplateZone.Create("schedule", "Schedule", "hour rows; start each entry with its time", ZoneKind.Rows, 60, 120, 400, 750, ZoneSit.Top, ["agenda"], count: 15, keys: ZoneKeys.Hours, firstKey: 7);

    private static string Refuse(Func<TemplateZone> make) => Assert.Throws<DomainException>(make).Message;

    [Fact]
    public void A_zone_of_each_kind_is_made_through_Create_and_keeps_only_what_its_kind_uses()
    {
        var flow = TemplateZone.Create("page", "Page", "ruled area", ZoneKind.Flow, 40, 40, 700, 900, ZoneSit.Row, count: 9, columns: 3, gap: 10, marker: ZoneMarker.Check, keys: ZoneKeys.Days);
        var field = TemplateZone.Create("title", "Title", "the title", ZoneKind.Field, 40, 40, 500, 40, ZoneSit.Middle);
        var rows = TemplateZone.Create("todo", "To-do", "checkbox rows", ZoneKind.Rows, 40, 100, 300, 320, ZoneSit.Line, count: 8, columns: 4, rule: 50, marker: ZoneMarker.Check);
        var cells = TemplateZone.Create("days", "Days", "one box per day", ZoneKind.Cells, 40, 100, 700, 500, ZoneSit.Row, count: 7, columns: 2, gap: 12, marker: ZoneMarker.Number, keys: ZoneKeys.Weekdays);

        // A flow is one area on lines (or a block at its top); it has no rows, columns, marker or keys.
        Assert.Equal((ZoneSit.Top, 0d, 1, 1, 0d, ZoneMarker.None, ZoneKeys.Index), (flow.Sit, flow.Rule, flow.Count, flow.Columns, flow.Gap, flow.Marker, flow.Keys));
        Assert.Equal(32d, TemplateZone.Create("page", "Page", "ruled area", ZoneKind.Flow, 40, 40, 700, 900).Rule);
        // A field is always a line of text, with the writing-line distance filled in.
        Assert.Equal((ZoneSit.Line, 36d), (field.Sit, field.Rule));
        // Rows can't sit on lines or have columns; cells can't have a marker or sit on rows.
        Assert.Equal((ZoneSit.Row, 1, 0d, 8), (rows.Sit, rows.Columns, rows.Rule, rows.Count));
        Assert.Equal((ZoneSit.Top, ZoneMarker.None, 2, 12d), (cells.Sit, cells.Marker, cells.Columns, cells.Gap));
        Assert.Equal(Notes(), Notes());
        Assert.NotEqual(Notes(), Notes("other"));
    }

    [Fact]
    public void A_zone_has_a_readable_id_a_label_a_purpose_and_a_few_other_names()
    {
        Assert.Equal(TemplateErrors.ZoneIdInvalid, Refuse(() => TemplateZone.Create("Notes", "Notes", "x", ZoneKind.Flow, 0, 0, 100, 100)));
        Assert.Equal(TemplateErrors.ZoneIdInvalid, Refuse(() => TemplateZone.Create("1st", "Notes", "x", ZoneKind.Flow, 0, 0, 100, 100)));
        Assert.Equal(TemplateErrors.ZoneLabelInvalid, Refuse(() => TemplateZone.Create("notes", " ", "x", ZoneKind.Flow, 0, 0, 100, 100)));
        Assert.Equal(TemplateErrors.ZonePurposeInvalid, Refuse(() => TemplateZone.Create("notes", "Notes", new string('x', 121), ZoneKind.Flow, 0, 0, 100, 100)));
        Assert.Equal(TemplateErrors.ZoneAliasesInvalid, Refuse(() => TemplateZone.Create("notes", "Notes", "x", ZoneKind.Flow, 0, 0, 100, 100, aliases: ["a", "b", "c", "d", "e", "f", "g"])));

        var zone = TemplateZone.Create(" notes ", "  Notes ", " free notes ", ZoneKind.Flow, 0, 0, 100, 100, aliases: ["todo", "TODO", " ", "tasks"]);

        Assert.Equal(("notes", "Notes", "free notes"), (zone.Id, zone.Label, zone.Purpose));
        Assert.Equal(["todo", "tasks"], zone.Aliases);
    }

    [Fact]
    public void A_zone_has_to_be_on_the_page_and_big_enough_to_write_in()
    {
        Assert.Equal(TemplateErrors.RegionInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Flow, 700, 0, 200, 100)));
        Assert.Equal(TemplateErrors.ZoneRuleInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Flow, 0, 0, 100, 100, rule: 4)));
        Assert.Equal(TemplateErrors.ZoneCountInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Rows, 0, 0, 100, 600, count: 41)));
        Assert.Equal(TemplateErrors.ZoneCountInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 100, 600, count: 43)));
        Assert.Equal(TemplateErrors.ZoneTooSmall, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Rows, 0, 0, 100, 100, count: 20)));
        Assert.Equal(TemplateErrors.ZoneColumnsInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 700, 500, count: 4, columns: 9)));
        Assert.Equal(TemplateErrors.ZoneTooSmall, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 100, 500, count: 8, columns: 8, gap: 20)));
        Assert.Equal(TemplateErrors.ZoneInsetInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Flow, 0, 0, 100, 100, inset: 500)));
        Assert.Equal(TemplateErrors.ColorInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Flow, 0, 0, 100, 100, color: "grey")));
    }

    [Fact]
    public void Hours_weekdays_and_days_only_fit_the_rows_or_cells_that_can_hold_them()
    {
        Assert.Equal(7, Hours().FirstKey);
        Assert.Equal(TemplateErrors.ZoneKeysInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Rows, 0, 0, 300, 700, count: 15, keys: ZoneKeys.Hours, firstKey: 12)));
        Assert.Equal(TemplateErrors.ZoneKeysInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 700, 600, count: 8, columns: 2, keys: ZoneKeys.Weekdays)));
        Assert.Equal(TemplateErrors.ZoneKeysInvalid, Refuse(() => TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 800, 800, count: 35, columns: 7, keys: ZoneKeys.Days)));
        // A first hour means nothing to a weekday list, so it is dropped.
        Assert.Equal(0, TemplateZone.Create("a", "A", "x", ZoneKind.Cells, 0, 0, 700, 600, count: 7, columns: 2, keys: ZoneKeys.Weekdays, firstKey: 9).FirstKey);
    }

    [Fact]
    public void A_spec_with_zones_reads_back_from_its_json_and_one_saved_before_zones_existed_still_reads()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var spec = TemplateSpec.Create("#ffffff", [], [Hours(), Notes()], "notes", " Write short lines. ");

        var json = JsonSerializer.Serialize(spec, options);
        var back = JsonSerializer.Deserialize<TemplateSpec>(json, options)!;
        var old = JsonSerializer.Deserialize<TemplateSpec>("""{"background":"#fffbeb","layers":[]}""", options)!;

        Assert.Equal(spec, back);
        Assert.Contains("\"kind\":\"Rows\"", json);
        Assert.Equal(("Write short lines.", "notes"), (back.Guidance, back.TitleZone));
        Assert.Equal(("#fffbeb", 0, 0), (old.Background, old.Layers.Count, old.Zones.Count));
        Assert.NotEqual(spec, TemplateSpec.Create("#ffffff", [], [Hours(), Notes("page")], null, null));
    }

    [Fact]
    public void A_spec_refuses_two_zones_with_one_id_too_many_zones_an_unknown_title_zone_and_a_long_note()
    {
        Assert.Equal(TemplateErrors.ZoneIdDuplicate, Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [], [Notes(), Notes()])).Message);
        Assert.Equal(TemplateErrors.TooManyZones(TemplateSpec.MaxZones), Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [], Enumerable.Range(0, 13).Select(i => Notes($"n{i}")))).Message);
        Assert.Equal(TemplateErrors.TitleZoneUnknown, Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [], [Notes()], "title")).Message);
        Assert.Equal(TemplateErrors.GuidanceInvalid, Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [], [Notes()], null, new string('x', 801))).Message);
        Assert.Equal(12, TemplateSpec.Create("#ffffff", [], Enumerable.Range(0, 12).Select(i => Notes($"n{i}"))).Zones.Count);
    }

    // ---- What the AI is told

    [Fact]
    public void A_template_with_sections_describes_them_to_the_AI_and_one_without_is_plain_paper()
    {
        var planner = CustomTemplate.Create("Daily", "d", "planners", "🗓️", TemplateSpec.Create("#ffffff", [], [Hours(), Notes()]), Admin);
        var written = CustomTemplate.Create("Daily", "d", "planners", "🗓️", TemplateSpec.Create("#ffffff", [], [Hours(), Notes()], "notes", "Use hours."), Admin);
        var plain = CustomTemplate.Create("Cream", "d", "basic", "📜", TemplateSpec.Blank, Admin);

        var guide = TemplateGuides.Describe(planner);

        Assert.Equal($"custom:{planner.Id}", guide.Key);
        Assert.Equal("""
            - schedule ("Schedule"): hour rows; start each entry with its time
            - notes ("Notes"): free notes
            """.ReplaceLineEndings("\n"), guide.Zones.ReplaceLineEndings("\n"));
        // No title section named: the first one is used. The note is made from the sections unless the admin wrote one.
        Assert.Equal("schedule", guide.TitleZone);
        Assert.Contains("\"Schedule\", \"Notes\"", guide.Format);
        Assert.Equal(("notes", "Use hours."), (TemplateGuides.Describe(written).TitleZone, TemplateGuides.Describe(written).Format));
        Assert.Null(TemplateGuides.Describe(plain).Format);
    }
}

using System.Text.Json;
using KaiNoteBook.Application.Ai;
using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Commands.Templates;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Queries.Notebooks;
using KaiNoteBook.Application.Templates;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;

namespace KaiNoteBook.Application.UnitTests.Templates;

/// <summary>The 15 templates the app started with are stored like any other template; these check their data, how a choice of one is resolved, and what is added to the format for them.</summary>
public class BuiltInTemplateTests
{
    private static readonly Guid Admin = Guid.NewGuid();

    // ---- The data

    [Fact]
    public void There_is_one_valid_built_in_template_for_each_template_the_app_started_with_under_the_id_its_key_gives()
    {
        var all = BuiltInTemplateCatalog.All;

        Assert.Equal(Enum.GetValues<Template>().Select(BuiltInTemplates.KeyOf).Order(), all.Select(t => t.BuiltInKey!).Order());
        Assert.All(all, t =>
        {
            Assert.Equal(BuiltInTemplates.IdOf(BuiltInTemplates.FromKey(t.BuiltInKey)!.Value), t.Id);
            Assert.True(t.IsBuiltIn && t.Published);
        });
        Assert.Equal("content-plan", BuiltInTemplates.KeyOf(Template.ContentPlan));
        Assert.Equal(Template.IdeaJournal, BuiltInTemplates.FromKey("idea-journal"));
        Assert.Null(BuiltInTemplates.FromKey("nope"));
    }

    [Fact]
    public void The_daily_planner_is_hour_rows_check_rows_and_a_notes_area_and_the_brainstorm_has_bubbles_that_follow_their_parts()
    {
        var daily = BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "daily").Spec;
        var brainstorm = BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "brainstorm").Spec;

        var hours = daily.Zones.Single(z => z.Id == "schedule");
        Assert.Equal((ZoneKind.Rows, 15, ZoneKeys.Hours, 7), (hours.Kind, hours.Count, hours.Keys, hours.FirstKey));
        Assert.Equal(ZoneMarker.Check, daily.Zones.Single(z => z.Id == "todo").Marker);
        Assert.Equal("title", daily.TitleZone);
        Assert.Equal(["notes"], daily.DefaultZones);

        var ideas = brainstorm.Zones.Single(z => z.Id == "ideas");
        Assert.Equal((ZoneKind.Spots, 6), (ideas.Kind, ideas.Spots.Count));
        Assert.Equal("ideas:1", ideas.Spots[0].Follows);
        Assert.Equal(6, brainstorm.Layers.Count(l => l.Kind == TemplateLayerKind.Connector));
        Assert.All(brainstorm.Layers.Where(l => l.Kind == TemplateLayerKind.Connector), l => Assert.Equal("main", l.From));
        Assert.True(brainstorm.Layers.Where(l => l.Key is not null).All(l => l.Movable));
    }

    [Fact]
    public void A_built_in_template_is_described_to_the_AI_with_its_sections_and_the_note_it_always_had()
    {
        var guide = TemplateGuides.Describe(BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "cornell"));

        Assert.Equal(("cornell", "Cornell notes", "title"), (guide.Key, guide.Name, guide.TitleZone));
        Assert.Contains("- cues (\"Cues\")", guide.Zones);
        Assert.Contains("Cornell method", guide.Format);
        Assert.Null(TemplateGuides.Describe(BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "blank")).Format);
    }

    // ---- The new parts of the format

    [Fact]
    public void A_colour_can_be_one_for_every_theme_with_some_transparency_or_a_light_and_a_dark_pair_and_anything_else_is_refused()
    {
        TemplateLayer Fill(string color) => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 100, 100, "#000000", fill: color);

        Assert.Equal("#abcdef", Fill("#ABCDEF").Fill);
        Assert.Equal("#abcdef80", Fill(" #ABCDEF80 ").Fill);
        Assert.Equal("#ffffff|#18181b", Fill("#FFFFFF|#18181B").Fill);
        foreach (var bad in new[] { "red", "#abc", "#abcdef|", "|#abcdef", "#abcdef|#123456|#654321", "#abcdefg0", "url(#x)" })
            Assert.Equal(TemplateErrors.ColorInvalid, Assert.Throws<DomainException>(() => Fill(bad)).Message);
    }

    [Fact]
    public void Ellipses_connectors_and_named_parts_are_made_through_Create_and_a_kind_drops_what_it_does_not_use()
    {
        var ellipse = TemplateLayer.Create(TemplateLayerKind.Ellipse, 288, 464, 240, 128, "#f59e0b", fill: "#f59e0b", radius: 50, key: "main", movable: true, shadow: true, rotation: 2);
        var line = TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 816, 100, "#e4e4e7", spacing: 32, thickness: 1, key: "card", dashed: true, movable: true, rotation: 3);
        var connector = TemplateLayer.Create(TemplateLayerKind.Connector, 5, 5, 5, 5, "#d4d4d8", thickness: 1.5, dashed: true, from: "main", to: "card");
        var label = TemplateLayer.Create(TemplateLayerKind.Label, 10, 10, 200, 20, "#a1a1aa", text: "Idea", fontSize: 11, tracking: 0.14, uppercase: true, mono: true, key: "card");

        Assert.Equal((0d, "main", true, true), (ellipse.Radius, ellipse.Key, ellipse.Movable, ellipse.Shadow));
        // A part that can't be dragged, turned or dashed doesn't keep those.
        Assert.Equal((false, 0d, false), (line.Dashed, line.Rotation, line.Movable));
        Assert.Equal("card", line.Key);
        // A connector joins two named parts, wherever it was said to be.
        Assert.Equal((0d, 0d, TemplateSpec.PageWidth, TemplateSpec.PageHeight), (connector.X, connector.Y, connector.Width, connector.Height));
        Assert.Equal((0.14, true, true), (label.Tracking, label.Uppercase, label.Mono));
        Assert.Equal(TemplateErrors.ConnectorKeysInvalid, Assert.Throws<DomainException>(() => TemplateLayer.Create(TemplateLayerKind.Connector, 0, 0, 1, 1, "#000000", thickness: 1, from: "a", to: "a")).Message);
        Assert.Equal(TemplateErrors.KeyInvalid, Assert.Throws<DomainException>(() => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 10, 10, "#000000", fill: "#ffffff", key: "Main Idea")).Message);
        Assert.Equal(TemplateErrors.RotationInvalid, Assert.Throws<DomainException>(() => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 10, 10, "#000000", fill: "#ffffff", rotation: 45)).Message);
        Assert.Equal(TemplateErrors.TrackingInvalid, Assert.Throws<DomainException>(() => TemplateLayer.Create(TemplateLayerKind.Label, 0, 0, 10, 10, "#000000", text: "x", fontSize: 11, tracking: 2)).Message);
    }

    [Fact]
    public void A_connector_has_to_join_parts_that_are_on_the_page_and_default_zones_have_to_be_zones()
    {
        var box = TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 10, 10, "#000000", fill: "#ffffff", key: "a");
        TemplateLayer Join(string to) => TemplateLayer.Create(TemplateLayerKind.Connector, 0, 0, 1, 1, "#000000", thickness: 1, from: "a", to: to);
        var notes = TemplateZone.Create("notes", "Notes", "free notes", ZoneKind.Flow, 0, 0, 100, 100);

        Assert.Single(TemplateSpec.Create("#ffffff", [box, TemplateLayer.Create(TemplateLayerKind.Box, 20, 0, 10, 10, "#000000", fill: "#ffffff", key: "b"), Join("b")]).Layers, l => l.Kind == TemplateLayerKind.Connector);
        Assert.Equal(TemplateErrors.ConnectorKeysInvalid, Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [box, Join("missing")])).Message);
        Assert.Equal(["notes"], TemplateSpec.Create("#ffffff", [], [notes], defaultZones: ["notes", " notes "]).DefaultZones);
        Assert.Equal(TemplateErrors.TitleZoneUnknown, Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", [], [notes], defaultZones: ["other"])).Message);
    }

    [Fact]
    public void Boxes_at_named_places_printed_boxes_and_table_columns_are_zones_too()
    {
        var spots = TemplateZone.Create("ideas", "Ideas", "bubbles", ZoneKind.Spots, 0, 0, 1, 1, ZoneSit.Middle, spots:
            [TemplateSpot.Create("1", 100, 178, 160, 64, "ideas:1"), TemplateSpot.Create("2", 556, 178, 160, 64)], placeholder: true);
        var weekdays = TemplateZone.Create("days", "Days", "a box a day", ZoneKind.Spots, 0, 0, 1, 1, ZoneSit.Line, keys: ZoneKeys.Weekdays, rule: 28,
            spots: [TemplateSpot.Create("Monday", 81, 180, 302, 148), TemplateSpot.Create("Tuesday", 433, 180, 302, 148)]);
        var code = TemplateZone.Create("code", "Code", "a snippet", ZoneKind.Box, 64, 323, 688, 288, accepts: ["CODE", "code"], placeholder: true);
        var plan = TemplateZone.Create("plan", "Plan", "table rows", ZoneKind.Rows, 64, 183, 688, 800, ZoneSit.Middle, count: 16,
            tableColumns: [TemplateColumn.Create("idea", 80, 267.5), TemplateColumn.Create("status", 614.4, 121.6)]);

        // The area is the box all its spots fit in.
        Assert.Equal((100d, 178d, 616d, 64d, 2), (spots.X, spots.Y, spots.Width, spots.Height, spots.Count));
        Assert.Equal(("ideas:1", true), (spots.Spots[0].Follows, spots.Placeholder));
        Assert.Equal((ZoneSit.Line, 28d), (weekdays.Sit, weekdays.Rule));
        Assert.Equal(["code"], code.Accepts);
        Assert.Equal(["idea", "status"], plan.TableColumns.Select(c => c.Key));
        Assert.Equal(TemplateErrors.SpotsCountInvalid, Assert.Throws<DomainException>(() => TemplateZone.Create("a", "A", "x", ZoneKind.Spots, 0, 0, 1, 1)).Message);
        Assert.Equal(TemplateErrors.SpotInvalid, Assert.Throws<DomainException>(() => TemplateZone.Create("a", "A", "x", ZoneKind.Spots, 0, 0, 1, 1, spots: [TemplateSpot.Create("1", 0, 0, 20, 20), TemplateSpot.Create("1", 30, 0, 20, 20)])).Message);
        Assert.Equal(TemplateErrors.ZoneTooSmall, Assert.Throws<DomainException>(() => TemplateSpot.Create("1", 0, 0, 5, 5)).Message);
        Assert.Equal(TemplateErrors.ZoneAcceptsInvalid, Assert.Throws<DomainException>(() => TemplateZone.Create("a", "A", "x", ZoneKind.Box, 0, 0, 100, 100, accepts: ["image"])).Message);
        Assert.Equal(TemplateErrors.ColumnInvalid, Assert.Throws<DomainException>(() => TemplateColumn.Create("Bad Key", 0, 50)).Message);
    }

    [Fact]
    public void A_layer_or_zone_stored_before_these_parts_existed_reads_back_with_their_defaults()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        const string oldLayer = """{"kind":"Lines","x":0,"y":96,"width":816,"height":960,"color":"#94a3b8","fill":null,"spacing":32,"thickness":1,"radius":0,"text":null,"fontSize":0,"bold":false,"align":"Left","opacity":0.7}""";
        const string oldZone = """{"id":"notes","label":"Notes","aliases":[],"purpose":"free notes","kind":"Flow","sit":"Line","x":60,"y":400,"width":700,"height":500,"count":1,"columns":1,"gap":0,"rule":32,"inset":0,"top":0,"marker":"None","keys":"Index","firstKey":0,"maxSize":"Lg","center":false,"guides":true,"color":"#94a3b8","opacity":1}""";

        var layer = JsonSerializer.Deserialize<TemplateLayer>(oldLayer, options)!;
        var zone = JsonSerializer.Deserialize<TemplateZone>(oldZone, options)!;
        var spec = JsonSerializer.Deserialize<TemplateSpec>($$"""{"background":"#fffbeb","layers":[{{oldLayer}}],"zones":[{{oldZone}}]}""", options)!;

        Assert.Equal((null, false, 0d, false), (layer.Key, layer.Dashed, layer.Rotation, layer.Movable));
        Assert.Equal((null, false, false, 0, 0), (zone.Accent, zone.Inverse, zone.Placeholder, zone.Spots.Count, zone.TableColumns.Count));
        Assert.Equal((1, 1, 0), (spec.Layers.Count, spec.Zones.Count, spec.DefaultZones.Count));
    }

    // ---- Retiring and deleting them

    private static (CreateNotebookCommandHandler Handler, FakeRepository<Notebook> Notebooks) CreateHandler(Domain.Users.Entities.User owner, params CustomTemplate[] stored)
    {
        var notebooks = new FakeRepository<Notebook>();
        return (new CreateNotebookCommandHandler(notebooks, new FakeRepository<Page>(), new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<CustomTemplate>(stored), TestEntitlements.For(owner, notebooks)), notebooks);
    }

    [Fact]
    public async Task A_built_in_template_that_was_retired_cannot_be_chosen_again_but_one_that_is_offered_or_not_stored_yet_can()
    {
        var owner = TestEntitlements.GoogleUser();
        var retired = BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "daily");
        retired.Unpublish();
        var (handler, _) = CreateHandler(owner, retired, BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "lined"));
        var (bare, _) = CreateHandler(owner);

        var refused = await handler.Handle(new(owner.Id, "Plan", Template.Daily), CancellationToken.None);
        var offered = await handler.Handle(new(owner.Id, "Notes", Template.Lined), CancellationToken.None);
        var notStored = await bare.Handle(new(owner.Id, "Notes", Template.Cornell), CancellationToken.None);

        Assert.Equal(TemplateApplicationErrors.NotAvailable, refused.Error);
        Assert.True(offered.IsSuccess && notStored.IsSuccess);
        retired.Publish();
    }

    [Fact]
    public async Task A_built_in_template_can_be_changed_and_retired_like_any_other_but_never_deleted()
    {
        var cornell = BuiltInTemplateCatalog.All.Single(t => t.BuiltInKey == "cornell");
        var templates = new FakeRepository<CustomTemplate>(cornell);
        var audit = new FakeAudit();
        var uow = new FakeUnitOfWork();
        var store = new TemplateTests.FakeAdminReadStore();

        var renamed = await new UpdateTemplateCommandHandler(templates, uow, store, audit).Handle(
            new(Admin, cornell.Id, new TemplateInput("Cornell", "My notes", "learning", "🎓", TemplateSpecDto.From(cornell.Spec))), CancellationToken.None);
        var delete = await new DeleteTemplateCommandHandler(templates, uow, store, audit).Handle(new(Admin, cornell.Id), CancellationToken.None);

        Assert.True(renamed.IsSuccess, renamed.Error);
        Assert.Equal(("Cornell", "My notes", 1), (cornell.Name, cornell.Description, cornell.Version));
        Assert.Equal(TemplateApplicationErrors.BuiltIn, delete.Error);
        Assert.Single(templates.Items);
        Assert.Equal("cornell", renamed.Value.Template.BuiltInKey);
    }

    [Fact]
    public async Task A_notebooks_content_comes_with_the_stored_built_in_templates_its_pages_use()
    {
        var owner = TestEntitlements.GoogleUser();
        var notebook = Notebook.Create(owner.Id, "Notes", Template.Blank);
        var page = notebook.AddPage(0, Template.Cornell);
        var handler = new GetNotebookContentQueryHandler(new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), new FakeRepository<CustomTemplate>(BuiltInTemplateCatalog.All.ToArray()));

        var content = await handler.Handle(new(notebook.Id, owner.Id, owner.Email!.Value), CancellationToken.None);

        // The page and the notebook's default (blank) each name a built-in, so both are sent.
        Assert.Equal(["blank", "cornell"], content!.CustomTemplates!.Select(t => t.BuiltInKey!).Order());
    }
}

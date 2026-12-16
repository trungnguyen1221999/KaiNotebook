using System.Text.Json;
using KaiNoteBook.Application.Commands.Admin;
using KaiNoteBook.Application.Commands.Notebooks;
using KaiNoteBook.Application.Commands.Templates;
using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Application.Common.Models;
using KaiNoteBook.Application.Demo;
using KaiNoteBook.Application.Queries.Notebooks;
using KaiNoteBook.Application.Queries.Templates;
using KaiNoteBook.Application.UnitTests.TestDoubles;
using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Logging.Abstractions;

namespace KaiNoteBook.Application.UnitTests.Templates;

public class TemplateTests
{
    private static readonly Guid Admin = Guid.NewGuid();

    private static TemplateLayer Lines(double spacing = 28) => TemplateLayer.Create(TemplateLayerKind.Lines, 60, 100, 700, 900, "#9ca3af", spacing: spacing, thickness: 1);

    private static TemplateSpec Spec(params TemplateLayer[] layers) => TemplateSpec.Create("#fffbeb", layers);

    private static CustomTemplate Made(bool published = true, string name = "Ruled cream")
    {
        var template = CustomTemplate.Create(name, "Cream paper with ruled lines", "basic", "📜", Spec(Lines()), Admin);
        if (published) template.Publish();
        return template;
    }

    private static TemplateInput Input(string name = "Study sheet", string category = "learning", string emoji = "🎓", params TemplateLayerDto[] layers) =>
        new(name, "For revision", category, emoji, new TemplateSpecDto("#ffffff", layers));

    private static TemplateLayerDto LinesDto(double spacing = 28) =>
        new(TemplateLayerKind.Lines, 60, 100, 700, 900, "#9ca3af", null, spacing, 1, 0, null, 0, false, TemplateTextAlign.Left, 1);

    // ---- The parts a template is made of

    [Fact]
    public void Every_kind_of_part_is_made_through_Create_and_a_kind_ignores_what_it_does_not_use()
    {
        var lines = TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 816, 1056, "#ABCDEF", spacing: 30, thickness: 1.5, opacity: 0.5);
        var sameLines = TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 816, 1056, "#abcdef", fill: "#000000", spacing: 30, thickness: 1.5, radius: 20, text: "ignored", fontSize: 40, bold: true, opacity: 0.5);
        var dots = TemplateLayer.Create(TemplateLayerKind.Dots, 40, 40, 700, 900, "#6b7280", spacing: 24, thickness: 2);
        var grid = TemplateLayer.Create(TemplateLayerKind.Grid, 40, 40, 700, 900, "#d1d5db", spacing: 24, thickness: 0.5);
        var box = TemplateLayer.Create(TemplateLayerKind.Box, 40, 40, 300, 120, "#111827", fill: "#fef3c7", thickness: 2, radius: 12);
        var label = TemplateLayer.Create(TemplateLayerKind.Label, 40, 20, 400, 40, "#111827", text: "  Weekly review  ", fontSize: 24, bold: true, align: TemplateTextAlign.Center);

        Assert.Equal("#abcdef", lines.Color);
        // What the kind doesn't use is dropped, so two parts that draw the same are equal.
        Assert.Equal(lines, sameLines);
        Assert.Equal(("Weekly review", 24, TemplateTextAlign.Center), (label.Text, label.FontSize, label.Align));
        Assert.Equal(("#fef3c7", 12d), (box.Fill, box.Radius));
        Assert.All(new[] { dots, grid }, d => Assert.Equal(24, d.Spacing));
    }

    [Theory]
    [InlineData(-1, 0, 100, 100)]
    [InlineData(0, 0, 0, 100)]
    [InlineData(0, 0, 100, -5)]
    [InlineData(700, 0, 200, 100)]
    [InlineData(0, 1000, 100, 100)]
    [InlineData(double.NaN, 0, 100, 100)]
    public void A_part_has_to_be_inside_the_page_and_have_a_size(double x, double y, double w, double h)
    {
        var error = Assert.Throws<DomainException>(() => TemplateLayer.Create(TemplateLayerKind.Lines, x, y, w, h, "#000000", spacing: 20, thickness: 1));

        Assert.Equal(TemplateErrors.RegionInvalid, error.Message);
    }

    [Fact]
    public void Colours_spacing_sizes_and_text_outside_their_range_are_refused_with_a_message_for_each()
    {
        string Refuse(Func<TemplateLayer> make) => Assert.Throws<DomainException>(make).Message;

        Assert.Equal(TemplateErrors.ColorInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 100, 100, "red", spacing: 20, thickness: 1)));
        Assert.Equal(TemplateErrors.ColorInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 100, 100, "#000000", fill: "url(#x)", thickness: 1)));
        Assert.Equal(TemplateErrors.SpacingInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Grid, 0, 0, 100, 100, "#000000", spacing: 2, thickness: 1)));
        Assert.Equal(TemplateErrors.ThicknessInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 100, 100, "#000000", spacing: 20, thickness: 0)));
        Assert.Equal(TemplateErrors.DotSizeInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Dots, 0, 0, 100, 100, "#000000", spacing: 20, thickness: 30)));
        Assert.Equal(TemplateErrors.RadiusInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 100, 100, "#000000", thickness: 1, radius: 500)));
        Assert.Equal(TemplateErrors.BoxNeedsLookInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Box, 0, 0, 100, 100, "#000000")));
        Assert.Equal(TemplateErrors.LabelTextInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Label, 0, 0, 100, 30, "#000000", text: "  ", fontSize: 14)));
        Assert.Equal(TemplateErrors.LabelTextInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Label, 0, 0, 100, 30, "#000000", text: new string('x', 81), fontSize: 14)));
        Assert.Equal(TemplateErrors.FontSizeInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Label, 0, 0, 100, 30, "#000000", text: "Hi", fontSize: 200)));
        Assert.Equal(TemplateErrors.OpacityInvalid, Refuse(() => TemplateLayer.Create(TemplateLayerKind.Lines, 0, 0, 100, 100, "#000000", spacing: 20, thickness: 1, opacity: 0)));
    }

    [Fact]
    public void A_spec_has_a_valid_background_a_limit_on_parts_and_reads_back_from_the_json_it_is_stored_as()
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var spec = Spec(Lines(), TemplateLayer.Create(TemplateLayerKind.Label, 60, 40, 300, 36, "#111827", text: "Title", fontSize: 24));

        var back = JsonSerializer.Deserialize<TemplateSpec>(JsonSerializer.Serialize(spec, options), options)!;

        Assert.Equal(spec, back);
        Assert.Contains("\"kind\":\"Lines\"", JsonSerializer.Serialize(spec, options));
        Assert.Equal(TemplateErrors.ColorInvalid, Assert.Throws<DomainException>(() => TemplateSpec.Create("white", [])).Message);
        Assert.Equal(TemplateErrors.TooManyLayers(TemplateSpec.MaxLayers), Assert.Throws<DomainException>(() => TemplateSpec.Create("#ffffff", Enumerable.Repeat(Lines(), TemplateSpec.MaxLayers + 1))).Message);
        Assert.Equal(TemplateSpec.MaxLayers, TemplateSpec.Create("#ffffff", Enumerable.Repeat(Lines(), TemplateSpec.MaxLayers)).Layers.Count);
    }

    // ---- The template itself

    [Fact]
    public void A_template_starts_as_a_draft_and_its_version_goes_up_only_when_the_look_changes()
    {
        var template = Made(published: false);

        Assert.False(template.Published);
        Assert.Equal(1, template.Version);

        template.Update("Ruled cream", "A new description", "basic", "📜", Spec(Lines()));
        Assert.Equal(1, template.Version);

        template.Update("Ruled cream", "A new description", "basic", "📜", Spec(Lines(spacing: 32)));
        Assert.Equal(2, template.Version);

        template.Publish();
        template.Publish();
        Assert.True(template.Published);
        template.Unpublish();
        Assert.False(template.Published);
    }

    [Fact]
    public void A_template_needs_a_name_a_known_category_and_an_emoji_and_keeps_to_its_limits()
    {
        string Refuse(string name = "Ok", string? description = "", string category = "basic", string emoji = "📜") =>
            Assert.Throws<DomainException>(() => CustomTemplate.Create(name, description, category, emoji, TemplateSpec.Blank, Admin)).Message;

        Assert.Equal(TemplateErrors.NameRequired, Refuse(name: "  "));
        Assert.Equal(TemplateErrors.NameTooLong(60), Refuse(name: new string('a', 61)));
        Assert.Equal(TemplateErrors.DescriptionTooLong(120), Refuse(description: new string('a', 121)));
        Assert.Equal(TemplateErrors.CategoryUnknown, Refuse(category: "nonsense"));
        Assert.Equal(TemplateErrors.EmojiRequired, Refuse(emoji: " "));
        Assert.Equal("learning", CustomTemplate.Create("  Cornell  ", null, " Learning ", " 🎓 ", TemplateSpec.Blank, Admin).Category);
    }

    // ---- Which paper a notebook or page has

    [Fact]
    public void A_choice_is_a_built_in_template_or_an_admin_made_one_and_a_custom_page_counts_as_blank_for_built_in_code()
    {
        var id = Guid.NewGuid();

        var custom = TemplateChoice.Custom(id);
        TemplateChoice builtIn = Template.Cornell;

        Assert.Equal((Template.Blank, id), (custom.Template, custom.CustomTemplateId));
        Assert.Equal((Template.Cornell, (Guid?)null), (builtIn.Template, builtIn.CustomTemplateId));
        Assert.Equal(custom, TemplateChoice.Of(Template.Daily, id));
        Assert.Throws<DomainException>(() => TemplateChoice.Custom(Guid.Empty));
        Assert.Throws<DomainException>(() => TemplateChoice.BuiltIn((Template)999));
    }

    [Fact]
    public void New_pages_follow_the_notebooks_default_and_changing_a_pages_paper_clears_its_edits_to_the_old_one()
    {
        var id = Guid.NewGuid();
        var notebook = Notebook.Create(Guid.NewGuid(), "Trip", TemplateChoice.Custom(id));

        var page = notebook.AddPage(0);
        page.ChangeTemplate(Template.Brainstorm);
        page.CustomizeSlot("ideas:1", "Mine", hidden: false);
        page.ChangeTemplate(Template.Brainstorm);
        var keptWhenSame = page.Slots.Count;
        page.ChangeTemplate(TemplateChoice.Custom(id));

        Assert.Equal(id, notebook.DefaultCustomTemplateId);
        Assert.Equal((Template.Blank, id), (notebook.DefaultTemplate, notebook.AddPage(1).CustomTemplateId));
        Assert.Equal(1, keptWhenSame);
        Assert.Empty(page.Slots);
        Assert.Equal(id, page.CustomTemplateId);
    }

    [Fact]
    public void A_slot_edit_is_made_through_Create_and_the_stored_json_of_older_pages_still_reads_back()
    {
        Assert.Equal("Marketing", TemplateSlot.Create(" Marketing ", false).Label);
        Assert.Throws<DomainException>(() => TemplateSlot.Create(new string('x', TemplateSlot.MaxLabelLength + 1), false));
        Assert.Throws<DomainException>(() => TemplateSlot.Create(null, false, TemplateSlot.MaxOffset + 1, 0));
        Assert.Throws<DomainException>(() => TemplateSlot.Create(null, false, double.NaN, 0));
        Assert.True(TemplateSlot.Create(null, false).IsDefault);

        // The shape the pages table already holds: default System.Text.Json property names, from before the value object had a factory.
        var stored = JsonSerializer.Deserialize<Dictionary<string, TemplateSlot>>("""{"ideas:2":{"Label":"Marketing","Hidden":false,"OffsetX":40,"OffsetY":-25}}""", (JsonSerializerOptions?)null)!;
        var again = JsonSerializer.Deserialize<Dictionary<string, TemplateSlot>>(JsonSerializer.Serialize(stored, (JsonSerializerOptions?)null), (JsonSerializerOptions?)null)!;

        Assert.Equal(TemplateSlot.Create("Marketing", false, 40, -25), stored["ideas:2"]);
        Assert.Equal(stored["ideas:2"], again["ideas:2"]);
    }

    // ---- Creating notebooks and saving pages with a custom template

    private static (CreateNotebookCommandHandler Handler, FakeRepository<Notebook> Notebooks, FakeRepository<Page> Pages) CreateHandler(User owner, params CustomTemplate[] templates)
    {
        var notebooks = new FakeRepository<Notebook>();
        var pages = new FakeRepository<Page>();
        return (new CreateNotebookCommandHandler(notebooks, pages, new FakeUnitOfWork(), new FakeFileStorage(), new FakeRepository<CustomTemplate>(templates), TestEntitlements.For(owner, notebooks)), notebooks, pages);
    }

    [Fact]
    public async Task A_notebook_can_start_from_a_published_template_and_its_first_page_uses_it_but_not_from_a_draft_or_one_that_is_not_there()
    {
        var owner = TestEntitlements.GoogleUser();
        var published = Made();
        var draft = Made(published: false, name: "Draft");
        var (handler, notebooks, pages) = CreateHandler(owner, published, draft);

        var ok = await handler.Handle(new(owner.Id, "Notes", Template.Blank, CustomTemplateId: published.Id), CancellationToken.None);
        var ofDraft = await handler.Handle(new(owner.Id, "Notes", Template.Blank, CustomTemplateId: draft.Id), CancellationToken.None);
        var missing = await handler.Handle(new(owner.Id, "Notes", Template.Blank, CustomTemplateId: Guid.NewGuid()), CancellationToken.None);
        var builtIn = await handler.Handle(new(owner.Id, "Plain", Template.Lined), CancellationToken.None);

        Assert.True(ok.IsSuccess, ok.Error);
        Assert.Equal(published.Id, ok.Value.CustomTemplateId);
        Assert.Equal(TemplateApplicationErrors.NotAvailable, ofDraft.Error);
        Assert.Equal(TemplateApplicationErrors.NotAvailable, missing.Error);
        Assert.Equal((Template.Lined, (Guid?)null), (builtIn.Value.Template, builtIn.Value.CustomTemplateId));
        Assert.Equal(2, notebooks.Items.Count);
        Assert.Equal(published.Id, pages.Items.First().CustomTemplateId);
    }

    private static (SaveNotebookContentCommandHandler Handler, Notebook Notebook, FakeRepository<Page> Pages, FakeUnitOfWork Uow) SaveHandler(User owner, Notebook notebook, Page[] pages, params CustomTemplate[] templates)
    {
        var uow = new FakeUnitOfWork();
        var repo = new FakeRepository<Page>(pages);
        return (new SaveNotebookContentCommandHandler(new FakeRepository<Notebook>(notebook), repo, uow, new FakeRepository<CustomTemplate>(templates)), notebook, repo, uow);
    }

    private static SaveNotebookContentCommand Save(User owner, Notebook notebook, params IReadOnlyList<PageOrder> pages) =>
        new(notebook.Id, owner.Id, owner.Email!.Value, pages, [], [], []);

    [Fact]
    public async Task Pages_can_be_given_a_published_template_and_a_retired_one_is_kept_by_the_pages_that_already_have_it_but_not_given_to_others()
    {
        var owner = TestEntitlements.GoogleUser();
        var published = Made();
        var retired = Made(name: "Retired");
        retired.Unpublish();
        var otherRetired = Made(name: "Other retired");
        otherRetired.Unpublish();
        var notebook = Notebook.Create(owner.Id, "Notes", Template.Blank);
        var usesRetired = notebook.AddPage(0, TemplateChoice.Custom(retired.Id));
        var plain = notebook.AddPage(1);
        var (handler, _, pages, uow) = SaveHandler(owner, notebook, [usesRetired, plain], published, retired, otherRetired);

        // Keeps what it has, and takes a published one.
        var kept = await handler.Handle(Save(owner, notebook, new PageOrder(usesRetired.Id, 0, Template.Blank, retired.Id), new PageOrder(plain.Id, 1, Template.Blank, published.Id)), CancellationToken.None);
        var first = (usesRetired.CustomTemplateId, plain.CustomTemplateId);
        var savesBefore = uow.Saves;
        // A retired template the notebook doesn't use can't be given to a page, and nothing is saved.
        var refused = await handler.Handle(Save(owner, notebook, new PageOrder(plain.Id, 1, Template.Blank, otherRetired.Id)), CancellationToken.None);
        var unknown = await handler.Handle(Save(owner, notebook, new PageOrder(plain.Id, 1, Template.Blank, Guid.NewGuid())), CancellationToken.None);
        var savesAfterRefusals = uow.Saves;
        // One the notebook already uses can go on more of its pages (duplicating a page), a new page may take a published one,
        // and a built-in choice replaces a custom one.
        var newId = Guid.NewGuid();
        var added = await handler.Handle(Save(owner, notebook, new PageOrder(newId, 2, Template.Blank, published.Id), new PageOrder(plain.Id, 1, Template.Blank, retired.Id), new PageOrder(usesRetired.Id, 0, Template.Cornell)), CancellationToken.None);

        Assert.True(kept.IsSuccess);
        Assert.Equal((retired.Id, published.Id), (first.Item1, first.Item2));
        Assert.Equal(TemplateApplicationErrors.NotAvailable, refused.Error);
        Assert.Equal(TemplateApplicationErrors.NotAvailable, unknown.Error);
        Assert.Equal(savesBefore, savesAfterRefusals);
        Assert.True(added.IsSuccess, added.Error);
        Assert.Equal(published.Id, pages.Items.Single(p => p.Id == newId).CustomTemplateId);
        Assert.Equal(retired.Id, plain.CustomTemplateId);
        Assert.Equal((Template.Cornell, (Guid?)null), (usesRetired.Template, usesRetired.CustomTemplateId));
    }

    [Fact]
    public async Task A_notebooks_content_comes_with_the_templates_its_pages_use_even_one_that_is_no_longer_offered()
    {
        var owner = TestEntitlements.GoogleUser();
        var retired = Made(name: "Retired");
        retired.Unpublish();
        var unrelated = Made(name: "Unrelated");
        var notebook = Notebook.Create(owner.Id, "Notes", Template.Blank);
        var page = notebook.AddPage(0, TemplateChoice.Custom(retired.Id));
        var handler = new GetNotebookContentQueryHandler(new FakeRepository<Notebook>(notebook), new FakeRepository<Page>(page), new FakeRepository<CustomTemplate>(retired, unrelated));

        var content = await handler.Handle(new(notebook.Id, owner.Id, owner.Email!.Value), CancellationToken.None);

        Assert.Equal(retired.Id, Assert.Single(content!.Pages).CustomTemplateId);
        var template = Assert.Single(content.CustomTemplates!);
        Assert.Equal(("Retired", false), (template.Name, template.Published));
    }

    // ---- What admins do

    private sealed record Rig(FakeRepository<CustomTemplate> Templates, FakeUnitOfWork Uow, FakeAudit Audit, FakeAdminReadStore Store);

    /// <summary>Only the usage lookup is used here.</summary>
    internal sealed class FakeAdminReadStore : KaiNoteBook.Application.Common.Interfaces.IAdminReadStore
    {
        public Dictionary<Guid, TemplateUsage> Uses { get; } = [];

        public Task<IReadOnlyDictionary<Guid, TemplateUsage>> GetTemplateUsageAsync(IReadOnlyCollection<Guid> templateIds, CancellationToken cancellationToken = default) =>
            Task.FromResult<IReadOnlyDictionary<Guid, TemplateUsage>>(Uses.Where(u => templateIds.Contains(u.Key)).ToDictionary(u => u.Key, u => u.Value));

        public Task<AdminCounts> GetCountsAsync(DateTimeOffset stuckBefore, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<RangeStatsDto> GetRangeStatsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<DayStatsDto>> GetDailyAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<AdminSubscriptionCounts> GetSubscriptionCountsAsync(DateTimeOffset now, DateTimeOffset graceCutoff, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<PagedDto<AdminUserRowDto>> ListUsersAsync(AdminUserFilter filter, DateTimeOffset now, DateTimeOffset graceCutoff, int page, int pageSize, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<AdminUserData?> GetUserAsync(Guid userId, int recentRuns, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<AdminSubscriptionDto>> ListSubscriptionsAsync(int take, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<KaiNoteBook.Domain.Billing.Subscription>> ListPaidUpSubscriptionsAsync(DateTimeOffset graceCutoff, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<KaiNoteBook.Domain.Billing.Payment>> ListPaymentsAsync(DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<AdminPaymentDto>> ListRecentPaymentsAsync(int take, CancellationToken cancellationToken = default) => throw new NotSupportedException();
    }

    private static Rig NewRig(params CustomTemplate[] templates) => new(new FakeRepository<CustomTemplate>(templates), new FakeUnitOfWork(), new FakeAudit(), new FakeAdminReadStore());

    [Fact]
    public async Task An_admin_makes_a_template_as_a_draft_changes_it_and_publishes_it_and_each_step_is_logged()
    {
        var rig = NewRig();
        var create = new CreateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Audit, new DemoOptions());
        var update = new UpdateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Store, rig.Audit);
        var publish = new SetTemplatePublishedCommandHandler(rig.Templates, rig.Uow, rig.Store, rig.Audit);

        var made = await create.Handle(new(Admin, Input(layers: LinesDto())), CancellationToken.None);
        var id = made.Value.Template.Id;
        var sameLook = await update.Handle(new(Admin, id, Input(name: "Study sheet 2", layers: LinesDto())), CancellationToken.None);
        var newLook = await update.Handle(new(Admin, id, Input(name: "Study sheet 2", layers: LinesDto(spacing: 40))), CancellationToken.None);
        var published = await publish.Handle(new(Admin, id, true), CancellationToken.None);
        await publish.Handle(new(Admin, id, true), CancellationToken.None);
        var retired = await publish.Handle(new(Admin, id, false), CancellationToken.None);

        Assert.False(made.Value.Template.Published);
        Assert.Equal(1, sameLook.Value.Template.Version);
        Assert.Equal(2, newLook.Value.Template.Version);
        Assert.True(published.Value.Template.Published);
        Assert.False(retired.Value.Template.Published);
        Assert.Equal(
            [AdminAuditActions.TemplateCreated, AdminAuditActions.TemplateUpdated, AdminAuditActions.TemplateUpdated, AdminAuditActions.TemplatePublished, AdminAuditActions.TemplateUnpublished],
            rig.Audit.Entries.Select(e => e.Action));
        Assert.Equal("Study sheet 2 (version 2)", rig.Audit.Entries[2].Detail);
        Assert.All(rig.Audit.Entries, e => Assert.Equal((Admin, id.ToString()), (e.Actor, e.Target)));
    }

    [Fact]
    public async Task A_template_with_something_out_of_range_is_refused_with_the_reason_and_nothing_is_saved_or_logged()
    {
        var rig = NewRig();
        var existing = Made();
        rig.Templates.Add(existing);
        var create = new CreateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Audit, new DemoOptions());
        var update = new UpdateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Store, rig.Audit);
        var bad = LinesDto(spacing: 1);

        var badSpacing = await create.Handle(new(Admin, Input(layers: bad)), CancellationToken.None);
        var badCategory = await create.Handle(new(Admin, Input(category: "nope")), CancellationToken.None);
        var updateBad = await update.Handle(new(Admin, existing.Id, Input(layers: bad)), CancellationToken.None);
        var missing = await update.Handle(new(Admin, Guid.NewGuid(), Input()), CancellationToken.None);

        Assert.Equal(TemplateErrors.SpacingInvalid, badSpacing.Error);
        Assert.Equal(TemplateErrors.CategoryUnknown, badCategory.Error);
        Assert.Equal(TemplateErrors.SpacingInvalid, updateBad.Error);
        Assert.Equal(TemplateApplicationErrors.NotFound, missing.Error);
        Assert.Equal(1, existing.Version);
        Assert.Equal(0, rig.Uow.Saves);
        Assert.Empty(rig.Audit.Entries);
    }

    [Fact]
    public async Task A_template_in_use_cannot_be_deleted_but_one_nobody_uses_can()
    {
        var used = Made(name: "Used");
        var free = Made(name: "Free");
        var rig = NewRig(used, free);
        rig.Store.Uses[used.Id] = new TemplateUsage(2, 5);
        var delete = new DeleteTemplateCommandHandler(rig.Templates, rig.Uow, rig.Store, rig.Audit);

        var refused = await delete.Handle(new(Admin, used.Id), CancellationToken.None);
        var removed = await delete.Handle(new(Admin, free.Id), CancellationToken.None);
        var gone = await delete.Handle(new(Admin, free.Id), CancellationToken.None);

        Assert.Equal(TemplateApplicationErrors.InUse(2, 5), refused.Error);
        Assert.Contains("2 notebooks and 5 pages", refused.Error);
        Assert.True(removed.IsSuccess);
        Assert.Equal(TemplateApplicationErrors.NotFound, gone.Error);
        Assert.Equal([used], rig.Templates.Items);
        var entry = Assert.Single(rig.Audit.Entries);
        Assert.Equal((AdminAuditActions.TemplateDeleted, free.Id.ToString(), "Free"), (entry.Action, entry.Target, entry.Detail));
    }

    [Fact]
    public async Task People_are_offered_only_published_templates_and_admins_see_all_of_them_with_their_use()
    {
        var published = Made(name: "Published");
        var draft = Made(published: false, name: "Draft");
        var rig = NewRig(published, draft);
        rig.Store.Uses[published.Id] = new TemplateUsage(1, 3);

        var offered = await new ListTemplatesQueryHandler(rig.Templates).Handle(new(), CancellationToken.None);
        var all = await new ListAdminTemplatesQueryHandler(rig.Templates, rig.Store).Handle(new(), CancellationToken.None);
        var one = await new GetAdminTemplateQueryHandler(rig.Templates, rig.Store).Handle(new(published.Id), CancellationToken.None);
        var none = await new GetAdminTemplateQueryHandler(rig.Templates, rig.Store).Handle(new(Guid.NewGuid()), CancellationToken.None);

        Assert.Equal(["Published"], offered.Select(t => t.Name));
        Assert.Equal(2, all.Count);
        Assert.Equal(new TemplateUsage(1, 3), one!.Usage);
        Assert.Equal(new TemplateUsage(0, 0), all.Single(t => t.Template.Name == "Draft").Usage);
        Assert.Equal("#fffbeb", one.Template.Spec.Background);
        Assert.Null(none);
    }

    [Fact]
    public async Task An_admin_saves_sections_with_a_template_and_changing_only_a_section_counts_as_a_new_look()
    {
        var rig = NewRig();
        var create = new CreateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Audit, new DemoOptions());
        var update = new UpdateTemplateCommandHandler(rig.Templates, rig.Uow, rig.Store, rig.Audit);
        TemplateInput WithNotes(string purpose, double height = 500) => new("Planner", "With sections", "planners", "🗓️",
            new TemplateSpecDto("#ffffff", [], [TemplateZoneDto.Of(TemplateZone.Create("notes", "Notes", purpose, ZoneKind.Flow, 60, 400, 700, 500, rule: 32)) with { Height = height }], "notes"));

        var made = await create.Handle(new(Admin, WithNotes("free notes")), CancellationToken.None);
        var id = made.Value.Template.Id;
        var same = await update.Handle(new(Admin, id, WithNotes("free notes")), CancellationToken.None);
        var changed = await update.Handle(new(Admin, id, WithNotes("things to remember")), CancellationToken.None);
        var tooBig = await create.Handle(new(Admin, WithNotes("free notes", height: 5000)), CancellationToken.None);

        Assert.Equal(("notes", "notes"), (made.Value.Template.Spec.Zones!.Single().Id, made.Value.Template.Spec.TitleZone));
        Assert.Equal((1, 2), (same.Value.Template.Version, changed.Value.Template.Version));
        Assert.Equal(TemplateErrors.RegionInvalid, tooBig.Error);
    }
}

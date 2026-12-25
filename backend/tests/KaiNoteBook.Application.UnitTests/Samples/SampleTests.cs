using KaiNoteBook.Application.Common;
using KaiNoteBook.Application.Samples;
using KaiNoteBook.Domain.Notebooks;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using KaiNoteBook.Domain.Users.ValueObjects;

namespace KaiNoteBook.Application.UnitTests.Samples;

public class SampleTests
{
    private static Cover Cobalt => Cover.Create(CoverPreset.Cobalt);

    [Fact]
    public void The_app_carries_its_sample_notebooks_with_content()
    {
        var samples = SampleCatalog.All;

        Assert.NotEmpty(samples);
        Assert.Equal(samples.Count, samples.Select(s => s.Notebook.Id).Distinct().Count());
        Assert.Equal(SampleCatalog.Ids, samples.Select(s => s.Notebook.Id));
        Assert.All(samples, s =>
        {
            Assert.NotEmpty(s.Pages);
            Assert.All(s.Pages, p => Assert.NotEmpty(p.Elements));
        });
    }

    [Fact]
    public void A_sample_belongs_to_the_system_account_and_anyone_can_open_it_but_nobody_can_change_it()
    {
        var sample = SampleCatalog.All[0].Notebook;

        Assert.Equal(SampleNotebooks.OwnerId, sample.OwnerId);
        Assert.Empty(sample.DomainEvents); // it must not show up as someone creating a notebook
        var role = NotebookAccess.Resolve(sample, Guid.NewGuid(), userEmail: null);
        Assert.Equal(NotebookRole.View, role);
        Assert.False(NotebookAccess.CanEdit(role!.Value));
    }

    [Fact]
    public void The_system_account_cannot_be_signed_in_to()
    {
        var system = User.CreateSystem(SampleNotebooks.OwnerId, SampleNotebooks.OwnerName);

        Assert.Equal(Role.System, system.Role);
        Assert.Null(system.GuestToken);
        Assert.Null(system.Email);
        Assert.Null(system.GoogleId);
    }

    [Fact]
    public void The_same_content_gives_the_same_fingerprint_and_a_change_gives_another()
    {
        var first = SampleCatalog.All[0];
        var again = SampleCatalog.All[0];
        Assert.Equal(first.Fingerprint(), again.Fingerprint());

        again.Pages[0].Elements.First().SetData("""{"text":"changed"}""");
        Assert.NotEqual(first.Fingerprint(), again.Fingerprint());
    }

    [Fact]
    public void The_order_of_the_keys_in_an_elements_data_does_not_change_the_fingerprint()
    {
        static string Print(string data)
        {
            var notebook = Notebook.CreateSample(Guid.Parse("5a3b1e00-0000-4000-8000-0000000000aa"), "Sample", "📓", Cobalt);
            var page = notebook.AddPage(0, id: Guid.Parse("5a3b1e00-0000-4000-8000-0000000000bb"));
            page.AddElement("text", 10, 10, 100, 40, 1, data, Guid.Parse("5a3b1e00-0000-4000-8000-0000000000cc"));
            return SampleCatalog.Fingerprint(notebook, [page]);
        }

        Assert.Equal(Print("""{"text":"hi","color":"ink","nested":{"a":1,"b":[1,2]}}"""), Print("""{"nested":{"b":[1,2],"a":1},"color":"ink","text":"hi"}"""));
        Assert.NotEqual(Print("""{"text":"hi"}"""), Print("""{"text":"hello"}"""));
    }
}

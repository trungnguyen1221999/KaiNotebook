using System.Text.Json;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using KaiNoteBook.Domain.Templates;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="Page"/> to the `pages` table.</summary>
public sealed class PageConfiguration : IEntityTypeConfiguration<Page>
{
    public void Configure(EntityTypeBuilder<Page> builder)
    {
        builder.ToTable("pages");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(p => p.NotebookId).HasColumnName("notebook_id").IsRequired();
        builder.Property(p => p.Position).HasColumnName("position").IsRequired();
        builder.Property(p => p.Template).HasColumnName("template").HasConversion<string>().IsRequired();

        // An admin-made template, used instead of a built-in one (the Template column then holds Blank). If an admin ever deletes the template
        // the pages fall back to Blank; the admin area refuses to delete one that is in use, so this is only a safety net.
        builder.Property(p => p.CustomTemplateId).HasColumnName("custom_template_id");
        builder.HasOne<CustomTemplate>().WithMany().HasForeignKey(p => p.CustomTemplateId).OnDelete(DeleteBehavior.SetNull);
        builder.Ignore(p => p.Choice);

        // The user's edits to the template's printed areas: a small JSON document, only ever read and written with the page.
        builder.Property<Dictionary<string, TemplateSlot>>("_slots")
            .HasColumnName("template_slots")
            .HasColumnType("jsonb")
            .HasDefaultValueSql("'{}'::jsonb")
            .HasConversion(
                slots => JsonSerializer.Serialize(slots, (JsonSerializerOptions?)null),
                json => JsonSerializer.Deserialize<Dictionary<string, TemplateSlot>>(json, (JsonSerializerOptions?)null) ?? new(),
                new ValueComparer<Dictionary<string, TemplateSlot>>(
                    (a, b) => JsonSerializer.Serialize(a, (JsonSerializerOptions?)null) == JsonSerializer.Serialize(b, (JsonSerializerOptions?)null),
                    slots => JsonSerializer.Serialize(slots, (JsonSerializerOptions?)null).GetHashCode(),
                    slots => new Dictionary<string, TemplateSlot>(slots)));
        builder.Property(p => p.CreatedAt).HasColumnName("created_at");
        builder.Property(p => p.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(p => new { p.NotebookId, p.Position });

        // Elements — Page owns them (cascade-deleted with it), reached only via
        // Page.Elements, never queried on their own. Element has no PageId
        // property, so the FK is a shadow property EF tracks on its own.
        builder.HasMany(p => p.Elements)
            .WithOne()
            .HasForeignKey("PageId")
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(p => p.Elements).UsePropertyAccessMode(PropertyAccessMode.Field);
    }
}

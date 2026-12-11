using KaiNoteBook.Domain.Notebooks.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>
/// Maps <see cref="Element"/> to the `page_elements` table — reached only
/// through <see cref="Page"/> (see <see cref="PageConfiguration"/> for the
/// owning side of the relationship).
/// </summary>
public sealed class ElementConfiguration : IEntityTypeConfiguration<Element>
{
    public void Configure(EntityTypeBuilder<Element> builder)
    {
        builder.ToTable("page_elements");
        builder.HasKey(e => e.Id);
        // The Domain always assigns Id itself (Page.AddElement/Element.Create) —
        // never the database — so EF must not treat a pre-set, non-default id as
        // "this might already exist": without this, a brand new Element reached only
        // via Page.Elements (never through a repository's own Add) gets an UPDATE
        // instead of an INSERT and fails with a concurrency exception.
        builder.Property(e => e.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property<Guid>("PageId").HasColumnName("page_id"); // the shadow FK configured in PageConfiguration
        // No limit existed in the old app; 32 comfortably covers the closed ELEMENT_TYPES
        // set (frontend/lib/notebooks/elements.ts) — the longest key today is "equation" (8 chars).
        builder.Property(e => e.Type).HasColumnName("type").HasMaxLength(32).IsRequired();
        builder.Property(e => e.X).HasColumnName("x").IsRequired();
        builder.Property(e => e.Y).HasColumnName("y").IsRequired();
        builder.Property(e => e.Width).HasColumnName("w").IsRequired();
        builder.Property(e => e.Height).HasColumnName("h").IsRequired();
        builder.Property(e => e.ZIndex).HasColumnName("z").IsRequired();
        // 200,000 mirrors the elementSchema size refine in elements.ts
        // ("Element is too large.").
        builder.Property(e => e.DataJson).HasColumnName("data").HasMaxLength(200_000).IsRequired();
        builder.Property(e => e.CreatedAt).HasColumnName("created_at");
        builder.Property(e => e.UpdatedAt).HasColumnName("updated_at");
    }
}

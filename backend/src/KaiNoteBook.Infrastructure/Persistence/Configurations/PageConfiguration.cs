using KaiNoteBook.Domain.Notebooks.Entities;
using Microsoft.EntityFrameworkCore;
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

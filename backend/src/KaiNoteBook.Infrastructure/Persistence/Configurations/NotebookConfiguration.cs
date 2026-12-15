using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Templates;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>
/// Maps <see cref="Notebook"/> to the `notebooks` table (db/schema.ts in the
/// Next.js app this was ported from).
/// </summary>
public sealed class NotebookConfiguration : IEntityTypeConfiguration<Notebook>
{
    public void Configure(EntityTypeBuilder<Notebook> builder)
    {
        builder.ToTable("notebooks");
        builder.HasKey(n => n.Id);
        builder.Property(n => n.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(n => n.OwnerId).HasColumnName("user_id").IsRequired();
        // 80 mirrors the title truncation in the old createNotebook action (frontend/lib/notebooks/actions.ts).
        builder.Property(n => n.Title).HasColumnName("title").HasMaxLength(80).IsRequired();
        // No limit existed in the old app; 32 comfortably covers multi-codepoint emoji (ZWJ sequences, skin tones).
        builder.Property(n => n.Emoji).HasColumnName("emoji").HasMaxLength(32).IsRequired();
        builder.Property(n => n.DefaultTemplate).HasColumnName("template").HasConversion<string>().IsRequired();
        // An admin-made template that is the default for new pages (the Template column then holds Blank); see PageConfiguration.
        builder.Property(n => n.DefaultCustomTemplateId).HasColumnName("custom_template_id");
        builder.HasOne<CustomTemplate>().WithMany().HasForeignKey(n => n.DefaultCustomTemplateId).OnDelete(DeleteBehavior.SetNull);
        builder.Ignore(n => n.DefaultChoice);
        builder.Property(n => n.LinkAccess).HasColumnName("link_access").HasConversion<string>().IsRequired();
        builder.Property(n => n.CreatedAt).HasColumnName("created_at");
        builder.Property(n => n.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(n => new { n.OwnerId, n.UpdatedAt });

        // Cover has no Id of its own — it's 2 columns on the notebooks row,
        // not its own table (an EF Core "owned type", not an entity).
        builder.OwnsOne(n => n.Cover, cover =>
        {
            cover.Property(c => c.Preset).HasColumnName("cover").HasConversion<string>().IsRequired();
            // 200 mirrors the coverImageKey validation in the old createNotebook action.
            cover.Property(c => c.CustomImageKey).HasColumnName("cover_image_key").HasMaxLength(200);
        });

        // Shares — Notebook owns them (cascade-deleted with it), reached only via
        // Notebook.Shares, never queried on their own; EF reads/writes the private
        // `_shares` backing field directly, since the navigation has no setter.
        builder.HasMany(n => n.Shares)
            .WithOne()
            .HasForeignKey(s => s.NotebookId)
            .OnDelete(DeleteBehavior.Cascade);
        builder.Navigation(n => n.Shares).UsePropertyAccessMode(PropertyAccessMode.Field);

        // Pages — a separate aggregate (see Page.cs), so Notebook has no in-memory
        // Pages collection. This relationship exists purely so the database cascades
        // the delete: deleting a notebook deletes its pages (and, by Page's own
        // cascade, their elements) without the Application layer loading any of them.
        builder.HasMany<Page>()
            .WithOne()
            .HasForeignKey(p => p.NotebookId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

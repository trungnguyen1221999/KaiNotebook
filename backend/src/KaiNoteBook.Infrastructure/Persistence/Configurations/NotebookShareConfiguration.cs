using KaiNoteBook.Domain.Common;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Notebooks.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>
/// Maps <see cref="NotebookShare"/> to the `notebook_shares` table — reached
/// only through <see cref="Notebook"/>, so this configuration exists purely
/// so EF Core knows how to persist the collection, not to make it queryable on its own.
/// </summary>
public sealed class NotebookShareConfiguration : IEntityTypeConfiguration<NotebookShare>
{
    public void Configure(EntityTypeBuilder<NotebookShare> builder)
    {
        builder.ToTable("notebook_shares");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(s => s.NotebookId).HasColumnName("notebook_id").IsRequired();

        // Email has no Id either — stored as a single plain string column via a value converter.
        // 254 is RFC 5321's max email address length; mirrors the .max(254) validation
        // in the old share actions (frontend/lib/notebooks/share-actions.ts).
        builder.Property(s => s.Email)
            .HasColumnName("email")
            .HasConversion(e => e.Value, v => Email.Create(v))
            .HasMaxLength(254)
            .IsRequired();

        builder.Property(s => s.Role).HasColumnName("role").HasConversion<string>().IsRequired();
        builder.Property(s => s.InvitedBy).HasColumnName("invited_by");
        builder.Property(s => s.CreatedAt).HasColumnName("created_at");
        builder.Property(s => s.UpdatedAt).HasColumnName("updated_at");

        // Mirrors the notebook_shares_notebook_email_uq / notebook_shares_email_idx
        // constraints from the old schema.
        builder.HasIndex(s => new { s.NotebookId, s.Email }).IsUnique();
        builder.HasIndex(s => s.Email);
    }
}

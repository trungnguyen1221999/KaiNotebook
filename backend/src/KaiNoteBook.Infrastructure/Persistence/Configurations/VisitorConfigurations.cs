using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="VisitorSessionRow"/> to `visitor_sessions`.</summary>
public sealed class VisitorSessionConfiguration : IEntityTypeConfiguration<VisitorSessionRow>
{
    public void Configure(EntityTypeBuilder<VisitorSessionRow> builder)
    {
        builder.ToTable("visitor_sessions");
        builder.HasKey(s => s.Id);
        builder.Property(s => s.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(s => s.VisitorHash).HasColumnName("visitor_hash").HasMaxLength(32).IsRequired();
        builder.Property(s => s.StartedAt).HasColumnName("started_at").IsRequired();
        builder.Property(s => s.LastSeenAt).HasColumnName("last_seen_at").IsRequired();
        builder.Property(s => s.CountryCode).HasColumnName("country_code").HasMaxLength(2);
        builder.Property(s => s.Country).HasColumnName("country").HasMaxLength(80);
        builder.Property(s => s.City).HasColumnName("city").HasMaxLength(100);
        builder.Property(s => s.Latitude).HasColumnName("latitude");
        builder.Property(s => s.Longitude).HasColumnName("longitude");
        builder.Property(s => s.ReferrerHost).HasColumnName("referrer_host").HasMaxLength(100);
        builder.Property(s => s.EntryPath).HasColumnName("entry_path").HasMaxLength(200).IsRequired();
        builder.Property(s => s.LastPath).HasColumnName("last_path").HasMaxLength(200).IsRequired();
        builder.Property(s => s.PageViews).HasColumnName("page_views").IsRequired();

        // Finding a visitor's open session, who was seen lately, and reports by the day a visit started.
        builder.HasIndex(s => new { s.VisitorHash, s.LastSeenAt });
        builder.HasIndex(s => s.LastSeenAt);
        builder.HasIndex(s => s.StartedAt);
    }
}

/// <summary>Maps <see cref="PageViewRow"/> to `page_views`.</summary>
public sealed class PageViewConfiguration : IEntityTypeConfiguration<PageViewRow>
{
    public void Configure(EntityTypeBuilder<PageViewRow> builder)
    {
        builder.ToTable("page_views");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).HasColumnName("id").ValueGeneratedNever();
        builder.Property(p => p.SessionId).HasColumnName("session_id").IsRequired();
        builder.Property(p => p.Path).HasColumnName("path").HasMaxLength(200).IsRequired();
        builder.Property(p => p.OccurredAt).HasColumnName("occurred_at").IsRequired();

        builder.HasIndex(p => p.OccurredAt);
        builder.HasIndex(p => p.SessionId);

        builder.HasOne<VisitorSessionRow>().WithMany().HasForeignKey(p => p.SessionId).OnDelete(DeleteBehavior.Cascade);
    }
}

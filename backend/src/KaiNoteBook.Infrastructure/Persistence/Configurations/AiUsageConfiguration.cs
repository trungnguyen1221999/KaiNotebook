using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="AiUsageRow"/> to the `ai_usage` table: one row per user and period, counting AI uses and scheduled task runs.</summary>
public sealed class AiUsageConfiguration : IEntityTypeConfiguration<AiUsageRow>
{
    public void Configure(EntityTypeBuilder<AiUsageRow> builder)
    {
        builder.ToTable("ai_usage");
        builder.HasKey(r => new { r.UserId, r.PeriodStart });
        builder.Property(r => r.UserId).HasColumnName("user_id");
        builder.Property(r => r.PeriodStart).HasColumnName("period_start");
        builder.Property(r => r.Count).HasColumnName("count").IsRequired();
        builder.Property(r => r.TaskRuns).HasColumnName("task_runs").HasDefaultValue(0).IsRequired();

        // Usage goes with the account when it is deleted.
        builder.HasOne<User>().WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

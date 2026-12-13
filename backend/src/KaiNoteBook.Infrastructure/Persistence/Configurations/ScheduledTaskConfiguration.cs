using System.Text.Json;
using KaiNoteBook.Domain.Notebooks.Entities;
using KaiNoteBook.Domain.Scheduling.Entities;
using KaiNoteBook.Domain.Scheduling.ValueObjects;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="ScheduledTask"/> to the `scheduled_tasks` table.</summary>
public sealed class ScheduledTaskConfiguration : IEntityTypeConfiguration<ScheduledTask>
{
    public void Configure(EntityTypeBuilder<ScheduledTask> builder)
    {
        builder.ToTable("scheduled_tasks");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(t => t.OwnerId).HasColumnName("user_id").IsRequired();
        builder.Property(t => t.Name).HasColumnName("name").HasMaxLength(ScheduledTask.MaxNameLength).IsRequired();
        builder.Property(t => t.Instructions).HasColumnName("instructions").HasMaxLength(ScheduledTask.MaxInstructionsLength).IsRequired();
        builder.Property(t => t.Cron).HasColumnName("cron").HasMaxLength(100).IsRequired();
        builder.Property(t => t.TimeZone).HasColumnName("timezone").HasMaxLength(64).IsRequired();
        builder.Property(t => t.Output).HasColumnName("output").HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(t => t.NotebookId).HasColumnName("notebook_id");
        builder.Property(t => t.NotebookTitle).HasColumnName("notebook_title").HasMaxLength(ScheduledTask.MaxNotebookTitleLength);
        builder.Property(t => t.Template).HasColumnName("template").HasConversion<string>().HasMaxLength(32).IsRequired();
        builder.Property(t => t.Enabled).HasColumnName("enabled").IsRequired();
        builder.Property(t => t.NotifyByEmail).HasColumnName("notify_by_email").HasDefaultValue(true).IsRequired();
        builder.Property(t => t.NextRunAt).HasColumnName("next_run_at");
        builder.Property(t => t.LastRunAt).HasColumnName("last_run_at");
        builder.Property(t => t.LastStatus).HasColumnName("last_status").HasConversion<string>().HasMaxLength(16);
        builder.Property(t => t.LastError).HasColumnName("last_error").HasMaxLength(2000);
        builder.Property(t => t.CreatedAt).HasColumnName("created_at");
        builder.Property(t => t.UpdatedAt).HasColumnName("updated_at");

        builder.HasIndex(t => new { t.OwnerId, t.CreatedAt });
        // The scheduler looks for enabled tasks that are due.
        builder.HasIndex(t => t.NextRunAt);

        builder.HasOne<User>().WithMany().HasForeignKey(t => t.OwnerId).OnDelete(DeleteBehavior.Cascade);
        // A deleted notebook leaves the task without a destination; the task is kept so it can be pointed at another one.
        builder.HasOne<Notebook>().WithMany().HasForeignKey(t => t.NotebookId).OnDelete(DeleteBehavior.SetNull);
    }
}

/// <summary>Maps <see cref="TaskRun"/> to the `task_runs` table.</summary>
public sealed class TaskRunConfiguration : IEntityTypeConfiguration<TaskRun>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public void Configure(EntityTypeBuilder<TaskRun> builder)
    {
        builder.ToTable("task_runs");
        builder.HasKey(r => r.Id);
        builder.Property(r => r.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(r => r.TaskId).HasColumnName("task_id").IsRequired();
        builder.Property(r => r.OwnerId).HasColumnName("user_id").IsRequired();
        builder.Property(r => r.Trigger).HasColumnName("trigger").HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(r => r.Status).HasColumnName("status").HasConversion<string>().HasMaxLength(16).IsRequired();
        builder.Property(r => r.CreatedAt).HasColumnName("created_at");
        builder.Property(r => r.StartedAt).HasColumnName("started_at");
        builder.Property(r => r.FinishedAt).HasColumnName("finished_at");
        builder.Property(r => r.Summary).HasColumnName("summary");
        builder.Property(r => r.Error).HasColumnName("error").HasMaxLength(2000);
        builder.Property(r => r.NotebookId).HasColumnName("notebook_id");
        builder.Property(r => r.PageId).HasColumnName("page_id");
        builder.Property(r => r.Changes).HasColumnName("changes").IsRequired();

        builder.Property<List<RunStep>>("_steps")
            .HasColumnName("steps")
            .HasColumnType("jsonb")
            .HasDefaultValueSql("'[]'::jsonb")
            .HasConversion(
                steps => JsonSerializer.Serialize(steps, Json),
                json => JsonSerializer.Deserialize<List<RunStep>>(json, Json) ?? new(),
                new ValueComparer<List<RunStep>>(
                    (a, b) => JsonSerializer.Serialize(a, Json) == JsonSerializer.Serialize(b, Json),
                    steps => JsonSerializer.Serialize(steps, Json).GetHashCode(),
                    steps => new List<RunStep>(steps)));

        builder.Ignore(r => r.Duration);
        builder.Ignore(r => r.Steps);

        builder.HasIndex(r => new { r.TaskId, r.CreatedAt });
        builder.HasIndex(r => new { r.OwnerId, r.CreatedAt });
        // The scheduler picks up queued manual runs.
        builder.HasIndex(r => r.Status);

        builder.HasOne<ScheduledTask>().WithMany().HasForeignKey(r => r.TaskId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<User>().WithMany().HasForeignKey(r => r.OwnerId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne<Notebook>().WithMany().HasForeignKey(r => r.NotebookId).OnDelete(DeleteBehavior.SetNull);
    }
}

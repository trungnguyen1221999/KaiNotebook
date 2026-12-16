using System.Text.Json;
using KaiNoteBook.Domain.Templates;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace KaiNoteBook.Infrastructure.Persistence.Configurations;

/// <summary>Maps <see cref="CustomTemplate"/> to the `custom_templates` table; the look is one JSON document.</summary>
public sealed class CustomTemplateConfiguration : IEntityTypeConfiguration<CustomTemplate>
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static string Write(TemplateSpec spec) => JsonSerializer.Serialize(spec, Json);

    private static TemplateSpec Read(string json) => JsonSerializer.Deserialize<TemplateSpec>(json, Json) ?? TemplateSpec.Blank;

    public void Configure(EntityTypeBuilder<CustomTemplate> builder)
    {
        builder.ToTable("custom_templates");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.Id).HasColumnName("id").ValueGeneratedNever();

        builder.Property(t => t.Name).HasColumnName("name").HasMaxLength(CustomTemplate.MaxNameLength).IsRequired();
        builder.Property(t => t.Description).HasColumnName("description").HasMaxLength(CustomTemplate.MaxDescriptionLength).IsRequired();
        builder.Property(t => t.Category).HasColumnName("category").HasMaxLength(24).IsRequired();
        builder.Property(t => t.Emoji).HasColumnName("emoji").HasMaxLength(16).IsRequired();
        builder.Property(t => t.Version).HasColumnName("version").IsRequired();
        builder.Property(t => t.Published).HasColumnName("published").IsRequired();
        builder.Property(t => t.CreatedBy).HasColumnName("created_by").IsRequired();
        builder.Property(t => t.BuiltInKey).HasColumnName("built_in_key").HasMaxLength(32);
        builder.Property(t => t.CreatedAt).HasColumnName("created_at");
        builder.Property(t => t.UpdatedAt).HasColumnName("updated_at");

        // The look is a small document that is only ever read and written with the template. It is compared as JSON, since a value
        // object holding a list can't be told apart from its old self by reference.
        builder.Property(t => t.Spec)
            .HasColumnName("spec")
            .HasColumnType("jsonb")
            .HasConversion(
                spec => Write(spec),
                json => Read(json),
                new ValueComparer<TemplateSpec>(
                    (a, b) => a != null && b != null && Write(a) == Write(b),
                    spec => Write(spec).GetHashCode(),
                    spec => Read(Write(spec))))
            .IsRequired();

        builder.HasIndex(t => t.Published);
        builder.HasIndex(t => t.BuiltInKey).IsUnique();
    }
}

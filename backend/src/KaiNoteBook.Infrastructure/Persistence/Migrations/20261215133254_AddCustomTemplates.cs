using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KaiNoteBook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCustomTemplates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "custom_template_id",
                table: "pages",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "custom_template_id",
                table: "notebooks",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "custom_templates",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: false),
                    description = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: false),
                    category = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    emoji = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    version = table.Column<int>(type: "integer", nullable: false),
                    published = table.Column<bool>(type: "boolean", nullable: false),
                    spec = table.Column<string>(type: "jsonb", nullable: false),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_custom_templates", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_pages_custom_template_id",
                table: "pages",
                column: "custom_template_id");

            migrationBuilder.CreateIndex(
                name: "IX_notebooks_custom_template_id",
                table: "notebooks",
                column: "custom_template_id");

            migrationBuilder.CreateIndex(
                name: "IX_custom_templates_published",
                table: "custom_templates",
                column: "published");

            migrationBuilder.AddForeignKey(
                name: "FK_notebooks_custom_templates_custom_template_id",
                table: "notebooks",
                column: "custom_template_id",
                principalTable: "custom_templates",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_pages_custom_templates_custom_template_id",
                table: "pages",
                column: "custom_template_id",
                principalTable: "custom_templates",
                principalColumn: "id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_notebooks_custom_templates_custom_template_id",
                table: "notebooks");

            migrationBuilder.DropForeignKey(
                name: "FK_pages_custom_templates_custom_template_id",
                table: "pages");

            migrationBuilder.DropTable(
                name: "custom_templates");

            migrationBuilder.DropIndex(
                name: "IX_pages_custom_template_id",
                table: "pages");

            migrationBuilder.DropIndex(
                name: "IX_notebooks_custom_template_id",
                table: "notebooks");

            migrationBuilder.DropColumn(
                name: "custom_template_id",
                table: "pages");

            migrationBuilder.DropColumn(
                name: "custom_template_id",
                table: "notebooks");
        }
    }
}

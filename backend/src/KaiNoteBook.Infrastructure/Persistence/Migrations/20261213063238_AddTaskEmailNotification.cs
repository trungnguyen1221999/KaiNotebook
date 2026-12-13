using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KaiNoteBook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddTaskEmailNotification : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "notify_by_email",
                table: "scheduled_tasks",
                type: "boolean",
                nullable: false,
                defaultValue: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "notify_by_email",
                table: "scheduled_tasks");
        }
    }
}

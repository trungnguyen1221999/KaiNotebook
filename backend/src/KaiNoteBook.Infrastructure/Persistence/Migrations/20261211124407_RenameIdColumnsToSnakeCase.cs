using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KaiNoteBook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class RenameIdColumnsToSnakeCase : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "Id",
                table: "users",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "pages",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "page_elements",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "notebooks",
                newName: "id");

            migrationBuilder.RenameColumn(
                name: "Id",
                table: "notebook_shares",
                newName: "id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.RenameColumn(
                name: "id",
                table: "users",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "pages",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "page_elements",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "notebooks",
                newName: "Id");

            migrationBuilder.RenameColumn(
                name: "id",
                table: "notebook_shares",
                newName: "Id");
        }
    }
}

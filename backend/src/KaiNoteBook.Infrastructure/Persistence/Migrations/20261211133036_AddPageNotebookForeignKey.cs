using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KaiNoteBook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPageNotebookForeignKey : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddForeignKey(
                name: "FK_pages_notebooks_notebook_id",
                table: "pages",
                column: "notebook_id",
                principalTable: "notebooks",
                principalColumn: "id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_pages_notebooks_notebook_id",
                table: "pages");
        }
    }
}

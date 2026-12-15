using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace KaiNoteBook.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddVisitorAnalytics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "visitor_sessions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    visitor_hash = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_seen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    country_code = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: true),
                    country = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    city = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    latitude = table.Column<double>(type: "double precision", nullable: true),
                    longitude = table.Column<double>(type: "double precision", nullable: true),
                    referrer_host = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    entry_path = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    last_path = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    page_views = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_visitor_sessions", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "page_views",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    session_id = table.Column<Guid>(type: "uuid", nullable: false),
                    path = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    occurred_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_page_views", x => x.id);
                    table.ForeignKey(
                        name: "FK_page_views_visitor_sessions_session_id",
                        column: x => x.session_id,
                        principalTable: "visitor_sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_page_views_occurred_at",
                table: "page_views",
                column: "occurred_at");

            migrationBuilder.CreateIndex(
                name: "IX_page_views_session_id",
                table: "page_views",
                column: "session_id");

            migrationBuilder.CreateIndex(
                name: "IX_visitor_sessions_last_seen_at",
                table: "visitor_sessions",
                column: "last_seen_at");

            migrationBuilder.CreateIndex(
                name: "IX_visitor_sessions_started_at",
                table: "visitor_sessions",
                column: "started_at");

            migrationBuilder.CreateIndex(
                name: "IX_visitor_sessions_visitor_hash_last_seen_at",
                table: "visitor_sessions",
                columns: new[] { "visitor_hash", "last_seen_at" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "page_views");

            migrationBuilder.DropTable(
                name: "visitor_sessions");
        }
    }
}

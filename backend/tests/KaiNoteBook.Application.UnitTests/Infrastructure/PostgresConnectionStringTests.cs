using KaiNoteBook.Infrastructure.Persistence;

namespace KaiNoteBook.Application.UnitTests.Infrastructure;

public class PostgresConnectionStringTests
{
    [Fact]
    public void A_database_url_becomes_an_Npgsql_connection_string()
    {
        var result = PostgresConnectionString.Normalize("postgresql://u_abc:p%40ss%2Fword@db.example.com:15430/app_db?sslmode=require");

        Assert.Equal("Host=db.example.com;Port=15430;Database=app_db;Username=u_abc;Password=p@ss/word;SSL Mode=Require;Trust Server Certificate=true", result);
    }

    [Fact]
    public void The_default_port_and_a_missing_ssl_mode_are_left_out()
    {
        Assert.Equal("Host=localhost;Database=kai;Username=me;Password=pw", PostgresConnectionString.Normalize("postgres://me:pw@localhost/kai"));
        Assert.Equal("Host=localhost;Database=kai;Username=me;Password=pw;SSL Mode=Disable", PostgresConnectionString.Normalize("postgres://me:pw@localhost/kai?sslmode=disable"));
    }

    [Theory]
    [InlineData("Host=localhost;Database=kai;Username=me;Password=pw")]
    [InlineData("")]
    [InlineData(null)]
    public void Anything_else_is_returned_as_it_is(string? value) =>
        Assert.Equal(value, PostgresConnectionString.Normalize(value));
}

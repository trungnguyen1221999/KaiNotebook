using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace KaiNoteBook.Infrastructure.Identity;

public sealed class JwtTokenGenerator : IJwtTokenGenerator
{
    private readonly IConfiguration _configuration;

    public JwtTokenGenerator(IConfiguration configuration)
    {
        _configuration = configuration;
    }

    public string GenerateToken(User user)
    {
        var secret = _configuration[AppSettings.Jwt.Secret]
            ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Jwt.Secret}");
        var expiryMinutes = _configuration.GetValue(AppSettings.Jwt.ExpiryMinutes, defaultValue: 60 * 24 * 7);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(ClaimTypes.Role, user.Role.ToString()),
            new("account_type", user.AccountType.ToString()),
        };
        if (user.Email is not null) claims.Add(new Claim(JwtRegisteredClaimNames.Email, user.Email.Value));
        if (user.Name is not null) claims.Add(new Claim(JwtRegisteredClaimNames.Name, user.Name));
        if (user.AvatarUrl is not null) claims.Add(new Claim("picture", user.AvatarUrl));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _configuration[AppSettings.Jwt.Issuer],
            audience: _configuration[AppSettings.Jwt.Audience],
            claims: claims,
            expires: DateTime.UtcNow.AddMinutes(expiryMinutes),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

using System.Text;
using KaiNoteBook.Infrastructure;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authentication.Google;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

namespace KaiNoteBook.Api.Authentication;

/// <summary>Wires up the app's 2 authentication concerns: the Google OAuth handshake, and validating the JWT it issues afterwards.</summary>
public static class GoogleAndJwtAuthenticationExtensions
{
    /// <summary>
    /// A short-lived cookie that only exists to carry the Google OAuth
    /// handshake from challenge to callback — never the app's real session
    /// (that's the JWT this flow issues at the end, see AuthController).
    /// </summary>
    public const string ExternalScheme = "External";

    public static IServiceCollection AddAppAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        var jwtSecret = configuration[AppSettings.Jwt.Secret]
            ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.Jwt.Secret}");

        services.AddAuthentication(options =>
        {
            options.DefaultScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultSignInScheme = ExternalScheme;
        })
            .AddCookie(ExternalScheme, options =>
            {
                options.Cookie.Name = "KaiNoteBook.External";
                options.ExpireTimeSpan = TimeSpan.FromMinutes(10);
            })
            .AddGoogle(GoogleDefaults.AuthenticationScheme, options =>
            {
                options.ClientId = configuration[AppSettings.GoogleAuthentication.ClientId]
                    ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.GoogleAuthentication.ClientId}");
                options.ClientSecret = configuration[AppSettings.GoogleAuthentication.ClientSecret]
                    ?? throw new InvalidOperationException($"Missing configuration: {AppSettings.GoogleAuthentication.ClientSecret}");
                options.SignInScheme = ExternalScheme;

                // Not mapped to a standard claim by default — need it for User.AvatarUrl.
                options.ClaimActions.MapJsonKey("picture", "picture");
            })
            .AddJwtBearer(options =>
            {
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = configuration[AppSettings.Jwt.Issuer],
                    ValidateAudience = true,
                    ValidAudience = configuration[AppSettings.Jwt.Audience],
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                };
            });

        services.AddAuthorization(options =>
            options.AddPolicy(AuthorizationPolicies.Admin, policy => policy.RequireAuthenticatedUser().AddRequirements(new AdminRequirement())));
        services.AddScoped<IAuthorizationHandler, AdminAuthorizationHandler>();

        return services;
    }
}

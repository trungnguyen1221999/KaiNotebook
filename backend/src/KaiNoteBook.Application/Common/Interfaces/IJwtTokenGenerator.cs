using KaiNoteBook.Domain.Users.Entities;

namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>Issues the access token a signed-in client uses on later requests (Authorization: Bearer ...).</summary>
public interface IJwtTokenGenerator
{
    string GenerateToken(User user);
}

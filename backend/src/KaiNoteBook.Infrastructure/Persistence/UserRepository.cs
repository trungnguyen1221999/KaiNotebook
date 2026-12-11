using KaiNoteBook.Application.Common.Interfaces;
using KaiNoteBook.Domain.Users.Entities;
using Microsoft.EntityFrameworkCore;

namespace KaiNoteBook.Infrastructure.Persistence;

public sealed class UserRepository : IUserRepository
{
    private readonly ApplicationDbContext _context;

    public UserRepository(ApplicationDbContext context)
    {
        _context = context;
    }

    public Task<User?> FindByGoogleIdAsync(string googleId, CancellationToken cancellationToken = default) =>
        _context.Users.FirstOrDefaultAsync(u => u.GoogleId == googleId, cancellationToken);

    public Task<User?> FindByGuestTokenAsync(string guestToken, CancellationToken cancellationToken = default) =>
        _context.Users.FirstOrDefaultAsync(u => u.GuestToken == guestToken, cancellationToken);

    public void Add(User user) => _context.Users.Add(user);
}

using Microsoft.EntityFrameworkCore;

namespace BeyondFest.Server.Data;

/// <summary>
/// The single SQLite database of the server. Entities are added slice by slice;
/// invariants (one claim per player, one reward per quest) are enforced with UNIQUE indexes here.
/// </summary>
public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options);

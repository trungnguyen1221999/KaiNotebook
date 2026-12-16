namespace KaiNoteBook.Application.Common.Interfaces;

/// <summary>Whether the request being handled comes from the admin demo's throwaway account.</summary>
public interface IDemoSession
{
    bool IsDemo { get; }
}

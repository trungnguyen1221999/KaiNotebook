namespace KaiNoteBook.Domain.Notebooks;

/// <summary>What marks a notebook as one of the app's own samples.</summary>
public static class SampleNotebooks
{
    /// <summary>The id of the system account that owns every sample. The same in every database, so a sample keeps its link.</summary>
    public static readonly Guid OwnerId = new("5a3b1e00-0000-4000-8000-000000000001");

    public const string OwnerName = "KaiNoteBook";
}

namespace KaiNoteBook.Domain.Scheduling.Errors;

/// <summary>Error messages for scheduled tasks, safe to show the user as they are.</summary>
public static class SchedulingErrors
{
    public const string NameRequired = "Give the task a name.";
    public const string NameTooLong = "Keep the name under 100 characters.";
    public const string InstructionsTooShort = "Describe what the agent should do.";
    public const string InstructionsTooLong = "Keep the instructions under 4000 characters.";
    public const string NotebookTitleRequired = "Name the notebook.";
    public const string NotebookTitleTooLong = "Keep the notebook name under 80 characters.";
    public const string NotebookRequired = "Pick the notebook the results go to.";
}

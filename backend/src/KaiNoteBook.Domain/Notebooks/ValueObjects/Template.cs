namespace KaiNoteBook.Domain.Notebooks.ValueObjects;

/// <summary>
/// A page's background style/guide — ported from the static catalog in
/// frontend/lib/notebooks/templates.ts (15 keys across 5 categories: Basic,
/// Planners, Creators, Learning, Developers). A closed set today; promote to
/// a persisted entity if templates need to become editable without a deploy
/// (e.g. from the admin area).
/// </summary>
public enum Template
{
    // Basic
    Blank,
    Lined,
    Grid,
    Dotted,

    // Planners
    Daily,
    Weekly,
    Monthly,

    // Creators
    ContentPlan,
    Brainstorm,
    IdeaJournal,

    // Learning
    StudyNotes,
    Cornell,
    Research,

    // Developers
    ProjectPlan,
    TechNotes,
}

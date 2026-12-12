namespace BeyondFest.Server.Features.Ai;

/// <summary>
/// Produces quest drafts for the organizer. A generator never writes to the database and never
/// grants anything: its draft goes through QuestDraftValidator and admin approval before publishing.
/// The draft schema and the scripted demo implementation (prepared scenarios S1-S4, no AI model at
/// runtime) arrive with the ai-quest slice.
/// </summary>
public interface IQuestGenerator;

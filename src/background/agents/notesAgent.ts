import type { AgentResponse, Note } from '../../types'
import { StorageService } from '../services/storageService'
import { AIService } from '../services/aiService'
import type { UserSettings } from '../../types'

export class NotesAgent {
  private ai: AIService
  private settings: UserSettings

  constructor(ai: AIService, settings: UserSettings) {
    this.ai = ai
    this.settings = settings
  }

  async execute(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const subAction = this.detectSubAction(userMessage)

    switch (subAction) {
      case 'create':
        return this.createNote(userMessage, entities)
      case 'search':
        return this.searchNotes(userMessage, entities)
      case 'delete':
        return this.deleteNote(userMessage, entities)
      case 'list':
        return this.listNotes()
      default:
        return this.listNotes()
    }
  }

  private detectSubAction(message: string): string {
    const lower = message.toLowerCase()
    if (lower.match(/\b(create|save|add|write|note down|remember|jot)\b/)) return 'create'
    if (lower.match(/\b(search|find|look for)\b/)) return 'search'
    if (lower.match(/\b(delete|remove|discard)\b/)) return 'delete'
    return 'list'
  }

  private async createNote(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    let title = entities.title
    let content = entities.content || userMessage

    if (!title) {
      const response = await this.ai.complete(
        [{ role: 'user', content: userMessage }],
        'Generate a short, descriptive title for this note (max 50 chars). Return ONLY the title, no punctuation at end.',
        80
      )
      title = response.content.trim().replace(/^["']|["']$/g, '')
    }

    const note: Note = {
      id: `note_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title,
      content,
      tags: entities.tags ? entities.tags.split(',').map((t) => t.trim()) : [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false,
    }

    await StorageService.saveNote(note)
    const notes = await StorageService.getNotes()

    return {
      success: true,
      message: `Note "${title}" has been saved. You have ${notes.length} note${notes.length !== 1 ? 's' : ''} in total.`,
      cardType: 'notes',
      cardData: { notes: notes.slice(0, 10), newNoteId: note.id },
      agentUsed: 'notes',
    }
  }

  private async searchNotes(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const query = entities.query || userMessage
    const notes = await StorageService.getNotes()
    const lower = query.toLowerCase()

    const results = notes.filter(
      (n) =>
        n.title.toLowerCase().includes(lower) ||
        n.content.toLowerCase().includes(lower) ||
        n.tags.some((t) => t.toLowerCase().includes(lower))
    )

    if (results.length === 0) {
      return {
        success: true,
        message: `No notes found matching "${query}".`,
        cardType: 'notes',
        cardData: { notes: [] },
        agentUsed: 'notes',
      }
    }

    return {
      success: true,
      message: `Found ${results.length} note${results.length !== 1 ? 's' : ''} matching "${query}".`,
      cardType: 'notes',
      cardData: { notes: results.slice(0, 10) },
      agentUsed: 'notes',
    }
  }

  private async deleteNote(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const notes = await StorageService.getNotes()
    const searchTerm = entities.title || entities.query

    if (searchTerm) {
      const note = notes.find((n) =>
        n.title.toLowerCase().includes(searchTerm.toLowerCase())
      )

      if (note) {
        await StorageService.deleteNote(note.id)
        const updated = await StorageService.getNotes()
        return {
          success: true,
          message: `Note "${note.title}" has been deleted.`,
          cardType: 'notes',
          cardData: { notes: updated.slice(0, 10) },
          agentUsed: 'notes',
        }
      }
    }

    return { success: false, message: "Couldn't find that note to delete.", agentUsed: 'notes' }
  }

  private async listNotes(): Promise<AgentResponse> {
    const notes = await StorageService.getNotes()

    if (notes.length === 0) {
      return {
        success: true,
        message: "You don't have any notes yet. Tell me to save a note and I'll create it!",
        cardType: 'notes',
        cardData: { notes: [] },
        agentUsed: 'notes',
      }
    }

    const pinned = notes.filter((n) => n.pinned)
    const recent = notes.filter((n) => !n.pinned).slice(0, 8)

    return {
      success: true,
      message: `You have ${notes.length} note${notes.length !== 1 ? 's' : ''}${pinned.length > 0 ? `, including ${pinned.length} pinned` : ''}.`,
      cardType: 'notes',
      cardData: { notes: [...pinned, ...recent].slice(0, 10) },
      agentUsed: 'notes',
    }
  }
}

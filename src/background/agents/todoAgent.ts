import type { AgentResponse, Todo } from '../../types'
import { StorageService } from '../services/storageService'
import { AIService } from '../services/aiService'
import type { UserSettings } from '../../types'

export class TodoAgent {
  private ai: AIService
  private settings: UserSettings

  constructor(ai: AIService, settings: UserSettings) {
    this.ai = ai
    this.settings = settings
  }

  async execute(
    action: string,
    userMessage: string,
    entities: Record<string, string>
  ): Promise<AgentResponse> {
    const subAction = this.detectSubAction(userMessage, entities)

    switch (subAction) {
      case 'create':
        return this.createTodo(userMessage, entities)
      case 'complete':
        return this.completeTodo(userMessage, entities)
      case 'delete':
        return this.deleteTodo(userMessage, entities)
      case 'list':
        return this.listTodos()
      default:
        return this.listTodos()
    }
  }

  private detectSubAction(message: string, entities: Record<string, string>): string {
    const lower = message.toLowerCase()
    if (entities.action) return entities.action

    if (lower.match(/\b(create|add|new|make|set)\b/)) return 'create'
    if (lower.match(/\b(complete|done|finish|check|mark)\b/)) return 'complete'
    if (lower.match(/\b(delete|remove|cancel)\b/)) return 'delete'
    if (lower.match(/\b(show|list|view|get|what)\b/)) return 'list'

    return 'list'
  }

  private async createTodo(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    let title = entities.title || entities.task

    if (!title) {
      const response = await this.ai.complete(
        [{ role: 'user', content: userMessage }],
        'Extract the task title from the user message. Return ONLY the task title, nothing else. Keep it concise (max 60 chars).',
        128
      )
      title = response.content.trim().replace(/^["']|["']$/g, '')
    }

    if (!title) {
      return { success: false, message: "I couldn't determine the task title. Please try again.", agentUsed: 'todo' }
    }

    const todo: Todo = {
      id: `todo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      text: title,
      completed: false,
      priority: (entities.priority as Todo['priority']) || 'medium',
      dueDate: entities.dueDate,
      createdAt: Date.now(),
      tags: entities.tags ? entities.tags.split(',') : [],
    }

    await StorageService.saveTodo(todo)
    const todos = await StorageService.getTodos()
    const pending = todos.filter((t) => !t.completed).length

    return {
      success: true,
      message: `Task "${title}" has been added to your list. You now have ${pending} pending task${pending !== 1 ? 's' : ''}.`,
      cardType: 'todo',
      cardData: { todos: todos.slice(0, 10), newTodoId: todo.id },
      agentUsed: 'todo',
    }
  }

  private async completeTodo(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const todos = await StorageService.getTodos()
    const searchTerm = entities.title || entities.task

    let todo: Todo | undefined

    if (searchTerm) {
      const lower = searchTerm.toLowerCase()
      todo = todos.find((t) => t.text.toLowerCase().includes(lower) && !t.completed)
    } else {
      const response = await this.ai.complete(
        [{ role: 'user', content: `Which task from this list does the user want to complete?\nTasks: ${todos.filter(t => !t.completed).map(t => t.text).join(', ')}\nUser said: "${userMessage}"\nReturn the exact task text or "none".` }],
        undefined,
        128
      )
      const match = response.content.trim()
      if (match !== 'none') {
        todo = todos.find((t) => t.text.toLowerCase().includes(match.toLowerCase()))
      }
    }

    if (!todo) {
      const pending = todos.filter((t) => !t.completed)
      return {
        success: true,
        message: "I couldn't find that specific task. Here are your pending tasks:",
        cardType: 'todo',
        cardData: { todos: pending.slice(0, 10) },
        agentUsed: 'todo',
      }
    }

    await StorageService.updateTodo(todo.id, { completed: true, completedAt: Date.now() })
    const updated = await StorageService.getTodos()
    const remaining = updated.filter((t) => !t.completed).length

    return {
      success: true,
      message: `Excellent! "${todo.text}" has been marked as complete. You have ${remaining} task${remaining !== 1 ? 's' : ''} remaining.`,
      cardType: 'todo',
      cardData: { todos: updated.slice(0, 10) },
      agentUsed: 'todo',
    }
  }

  private async deleteTodo(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const todos = await StorageService.getTodos()
    const searchTerm = entities.title || entities.task

    if (searchTerm) {
      const lower = searchTerm.toLowerCase()
      const todo = todos.find((t) => t.text.toLowerCase().includes(lower))

      if (todo) {
        await StorageService.deleteTodo(todo.id)
        const updated = await StorageService.getTodos()
        return {
          success: true,
          message: `"${todo.text}" has been removed from your task list.`,
          cardType: 'todo',
          cardData: { todos: updated.slice(0, 10) },
          agentUsed: 'todo',
        }
      }
    }

    return {
      success: false,
      message: "I couldn't find that task to delete. Please specify the task name.",
      agentUsed: 'todo',
    }
  }

  private async listTodos(): Promise<AgentResponse> {
    const todos = await StorageService.getTodos()
    const pending = todos.filter((t) => !t.completed)
    const completed = todos.filter((t) => t.completed).slice(0, 5)

    if (todos.length === 0) {
      return {
        success: true,
        message: "Your task list is empty. Tell me to create a task and I'll add it for you!",
        cardType: 'todo',
        cardData: { todos: [] },
        agentUsed: 'todo',
      }
    }

    const completionRate = todos.length > 0
      ? Math.round((todos.filter((t) => t.completed).length / todos.length) * 100)
      : 0

    return {
      success: true,
      message: `You have ${pending.length} pending task${pending.length !== 1 ? 's' : ''} and ${completed.length} completed today. Completion rate: ${completionRate}%.`,
      cardType: 'todo',
      cardData: { todos: [...pending, ...completed].slice(0, 15) },
      agentUsed: 'todo',
    }
  }
}

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, Trash2, Plus, Circle } from 'lucide-react'
import type { Todo } from '../../types'
import { sendMessage, generateId } from '../../utils/chromeMessaging'

interface Props {
  todos: Todo[]
  newTodoId?: string
  onUpdate?: (todos: Todo[]) => void
}

const priorityColors: Record<Todo['priority'], string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#10b981',
}

export function TodoCard({ todos: initialTodos, newTodoId, onUpdate }: Props) {
  const [todos, setTodos] = useState(initialTodos)
  const [newText, setNewText] = useState('')
  const [adding, setAdding] = useState(false)
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('active')

  const filtered = todos.filter((t) => {
    if (filter === 'active') return !t.completed
    if (filter === 'done') return t.completed
    return true
  })

  const completedCount = todos.filter((t) => t.completed).length
  const completionRate = todos.length > 0 ? Math.round((completedCount / todos.length) * 100) : 0

  const toggleTodo = async (id: string) => {
    const todo = todos.find((t) => t.id === id)
    if (!todo) return

    const updated = todos.map((t) =>
      t.id === id
        ? { ...t, completed: !t.completed, completedAt: !t.completed ? Date.now() : undefined }
        : t
    )
    setTodos(updated)
    onUpdate?.(updated)

    await sendMessage('UPDATE_TODO', {
      id,
      updates: { completed: !todo.completed, completedAt: !todo.completed ? Date.now() : undefined },
    })
  }

  const deleteTodo = async (id: string) => {
    const updated = todos.filter((t) => t.id !== id)
    setTodos(updated)
    onUpdate?.(updated)
    await sendMessage('DELETE_TODO', { id })
  }

  const addTodo = async () => {
    if (!newText.trim()) return

    const todo: Todo = {
      id: generateId(),
      text: newText.trim(),
      completed: false,
      priority: 'medium',
      createdAt: Date.now(),
      tags: [],
    }

    const updated = [todo, ...todos]
    setTodos(updated)
    onUpdate?.(updated)
    setNewText('')
    setAdding(false)

    await sendMessage('SAVE_TODO', { todo })
  }

  return (
    <motion.div
      className="glass-card neon-border overflow-hidden"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="p-4 pb-2">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-ai-personal-assistant-text font-semibold flex items-center gap-2">
              📋 Tasks
            </h3>
            <p className="text-ai-personal-assistant-muted text-xs">
              {completedCount}/{todos.length} completed
            </p>
          </div>
          <button
            onClick={() => setAdding(!adding)}
            className="p-1.5 rounded-lg bg-ai-personal-assistant-primary/10 border border-ai-personal-assistant-primary/30 text-ai-personal-assistant-primary hover:bg-ai-personal-assistant-primary/20 transition-colors"
          >
            <Plus size={14} />
          </button>
        </div>

        {/* Progress bar */}
        <div className="h-1 bg-ai-personal-assistant-border/30 rounded-full overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-ai-personal-assistant-primary to-ai-personal-assistant-secondary rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${completionRate}%` }}
            transition={{ duration: 0.5 }}
          />
        </div>
      </div>

      {/* Add input */}
      <AnimatePresence>
        {adding && (
          <motion.div
            className="px-4 pb-3"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTodo()}
                placeholder="New task..."
                className="input-ai-personal-assistant text-sm flex-1"
                autoFocus
              />
              <button onClick={addTodo} className="ai-personal-assistant-btn-primary text-xs px-3 py-1.5">
                Add
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filter tabs */}
      <div className="flex gap-1 px-4 pb-2">
        {(['active', 'done', 'all'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`text-[10px] px-2 py-0.5 rounded capitalize transition-colors ${
              filter === f
                ? 'bg-ai-personal-assistant-primary/20 text-ai-personal-assistant-primary border border-ai-personal-assistant-primary/40'
                : 'text-ai-personal-assistant-muted hover:text-ai-personal-assistant-text'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Todo list */}
      <div className="px-4 pb-4 max-h-56 overflow-y-auto space-y-1.5">
        <AnimatePresence>
          {filtered.length === 0 && (
            <motion.p
              className="text-ai-personal-assistant-muted text-xs text-center py-4"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              {filter === 'active' ? 'No pending tasks!' : 'No tasks here'}
            </motion.p>
          )}
          {filtered.map((todo) => (
            <motion.div
              key={todo.id}
              layout
              initial={todo.id === newTodoId ? { x: -20, opacity: 0 } : false}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 20, opacity: 0 }}
              className={`flex items-center gap-2 p-2 rounded-lg transition-colors group ${
                todo.id === newTodoId
                  ? 'bg-ai-personal-assistant-primary/10 border border-ai-personal-assistant-primary/30'
                  : 'bg-ai-personal-assistant-dark/40 hover:bg-ai-personal-assistant-dark/60'
              }`}
            >
              <button
                onClick={() => toggleTodo(todo.id)}
                className="flex-shrink-0 transition-colors"
              >
                {todo.completed ? (
                  <div className="w-4 h-4 rounded-full bg-ai-personal-assistant-success flex items-center justify-center">
                    <Check size={10} className="text-white" />
                  </div>
                ) : (
                  <Circle
                    size={16}
                    style={{ color: priorityColors[todo.priority] }}
                    className="opacity-70 hover:opacity-100"
                  />
                )}
              </button>

              <span
                className={`flex-1 text-xs leading-tight ${
                  todo.completed ? 'line-through text-ai-personal-assistant-muted' : 'text-ai-personal-assistant-text'
                }`}
              >
                {todo.text}
              </span>

              <div
                className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                style={{ backgroundColor: priorityColors[todo.priority] }}
              />

              <button
                onClick={() => deleteTodo(todo.id)}
                className="opacity-0 group-hover:opacity-100 text-ai-personal-assistant-muted hover:text-ai-personal-assistant-danger transition-all"
              >
                <Trash2 size={12} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

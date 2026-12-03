'use client'

import { useAuth } from '@/context/AuthContext'
import { useChat } from '@/context/ChatContext'
import type { User } from '@/types'
import clsx from 'clsx'

interface Props {
  users: User[]
  selectedIds: string[]
  onToggle: (id: string) => void
}

export default function UserList({ users, selectedIds, onToggle }: Props) {
  const { user: currentUser } = useAuth()
  const { onlineUserIds } = useChat()
  const filtered = users.filter((u) => u.id !== currentUser?.id)

  if (filtered.length === 0) {
    return (
      <p className="text-center text-sm text-gray-500 py-8">
        No hay otros usuarios registrados todavía.
      </p>
    )
  }

  return (
    <ul className="divide-y divide-gray-100">
      {filtered.map((user) => {
const selected = selectedIds?.includes(user.id) ?? false
const isOnline = onlineUserIds?.includes(user.id) ?? false
        return (
          <li key={user.id}>
            <button
              type="button"
              onClick={() => onToggle(user.id)}
              className={clsx(
                'w-full flex items-center gap-3 p-3 text-left transition-colors rounded-lg',
                selected ? 'bg-brand-50' : 'hover:bg-gray-50'
              )}
            >
              <div className="relative w-9 h-9 rounded-full bg-brand-100 text-brand-700 font-semibold text-sm flex items-center justify-center flex-shrink-0">
                {user.name[0]?.toUpperCase()}
                {isOnline && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-white" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm text-gray-900 truncate">{user.name}</p>
                <p className="text-xs text-gray-500 truncate">{user.email}</p>
              </div>
              <div
                className={clsx(
                  'w-5 h-5 rounded-md border flex items-center justify-center transition-colors',
                  selected ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-300'
                )}
              >
                {selected && (
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={3}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
              </div>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
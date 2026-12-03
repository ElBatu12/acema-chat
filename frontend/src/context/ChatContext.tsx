'use client'

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { chatsApi, usersApi } from '@/lib/api'
import { useAuth } from './AuthContext'
import { useSocket } from './SocketContext'
import type { Chat, User, Message } from '@/types'

interface ChatContextType {
  chats: Chat[]
  users: User[]
  messages: Record<string, Message[]>
  loadingChats: boolean
  loadingUsers: boolean
  loadingMessages: boolean
  fetchChats: () => Promise<void>
  fetchUsers: () => Promise<void>
  fetchMessages: (chatId: string) => Promise<void>
  createChat: (participantIds: string[], name?: string) => Promise<Chat>
  onlineUserIds: string[]
  notice: { text: string; online: boolean } | null
}

const ChatContext = createContext<ChatContextType | undefined>(undefined)

export function ChatProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { socket } = useSocket()

  const [chats, setChats] = useState<Chat[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [messages, setMessages] = useState<Record<string, Message[]>>({})
  const [loadingChats, setLoadingChats] = useState(false)
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [loadingMessages, setLoadingMessages] = useState(false)

  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([])
  const [notice, setNotice] = useState<{ text: string; online: boolean } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>()

  const showNotice = useCallback((text: string, online: boolean) => {
    setNotice({ text, online })
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(null), 3500)
  }, [])

  const fetchChats = useCallback(async () => {
    if (!user) return
    setLoadingChats(true)
    try {
      const data = await chatsApi.list()
      setChats(data)
    } finally {
      setLoadingChats(false)
    }
  }, [user])

  const fetchUsers = useCallback(async () => {
    if (!user) return
    setLoadingUsers(true)
    try {
      const data = await usersApi.list()
      setUsers(data)
    } finally {
      setLoadingUsers(false)
    }
  }, [user])

  const fetchMessages = useCallback(async (chatId: string) => {
    setLoadingMessages(true)
    try {
      const data = await chatsApi.messages(chatId)
      setMessages((prev) => ({ ...prev, [chatId]: data }))
    } finally {
      setLoadingMessages(false)
    }
  }, [])

  const createChat = useCallback(
    async (participantIds: string[], name?: string): Promise<Chat> => {
      const data = await chatsApi.create({ participant_ids: participantIds, name })
      setChats((prev) => {
        const exists = prev.some((c) => c.id === data.id)
        if (exists) return prev
        return [data, ...prev]
      })
      return data
    },
    []
  )

  useEffect(() => {
    if (!user) {
      setChats([])
      setUsers([])
      setMessages({})
      setOnlineUserIds([])
      return
    }
    fetchChats()
    fetchUsers()
  }, [user, fetchChats, fetchUsers])

  useEffect(() => {
    if (!socket) return

    const handleNewMessage = (msg: Message) => {
      setMessages((prev) => {
        const list = prev[msg.chat_id] || []
        if (list.some((m) => m.id === msg.id)) return prev
        return { ...prev, [msg.chat_id]: [...list, msg] }
      })
    }

    const handleChatUpdated = (msg: Message) => {
      setChats((prev) => {
        const exists = prev.some((c) => c.id === msg.chat_id)
        if (!exists) {
          fetchChats()
          return prev
        }
        const updated = prev.map((c) =>
          c.id === msg.chat_id ? { ...c, last_message: msg, updated_at: msg.created_at } : c
        )
        return [...updated].sort((a, b) => {
          const ta = a.last_message?.created_at || a.updated_at || a.created_at
          const tb = b.last_message?.created_at || b.updated_at || b.created_at
          return new Date(tb).getTime() - new Date(ta).getTime()
        })
      })
    }

    socket.on('new_message', handleNewMessage)
    socket.on('chat_updated', handleChatUpdated)

    return () => {
      socket.off('new_message', handleNewMessage)
      socket.off('chat_updated', handleChatUpdated)
    }
  }, [socket, fetchChats])

  useEffect(() => {
    if (!socket) return

    const loadOnline = () => {
      socket.emit('get_online_users', (ids: string[]) => setOnlineUserIds(ids || []))
    }
    const onUserOnline = ({ user_id, name }: { user_id: string; name: string }) => {
      setOnlineUserIds((prev) => (prev.includes(user_id) ? prev : [...prev, user_id]))
      showNotice(`${name} se conectó`, true)
    }
    const onUserOffline = ({ user_id, name }: { user_id: string; name: string }) => {
      setOnlineUserIds((prev) => prev.filter((id) => id !== user_id))
      showNotice(`${name} se desconectó`, false)
    }
    const clearOnline = () => setOnlineUserIds([])

    if (socket.connected) loadOnline()
    socket.on('connect', loadOnline)
    socket.on('disconnect', clearOnline)
    socket.on('user_online', onUserOnline)
    socket.on('user_offline', onUserOffline)

    return () => {
      socket.off('connect', loadOnline)
      socket.off('disconnect', clearOnline)
      socket.off('user_online', onUserOnline)
      socket.off('user_offline', onUserOffline)
    }
  }, [socket, showNotice])

  return (
    <ChatContext.Provider
      value={{
        chats,
        users,
        messages,
        loadingChats,
        loadingUsers,
        loadingMessages,
        fetchChats,
        fetchUsers,
        fetchMessages,
        createChat,
        onlineUserIds,
        notice,
      }}
    >
      {children}
    </ChatContext.Provider>
  )
}

export function useChat() {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChat debe usarse dentro de ChatProvider')
  return ctx
}
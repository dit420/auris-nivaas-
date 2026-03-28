import { useState, useEffect, useRef } from 'react';
import { sendMessage, onNewMessages } from '../services/chatService';
import './ChatPanel.css';

export default function ChatPanel({ isOpen, onClose, roomId, userId, username }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (!roomId) return;

    const unsub = onNewMessages(roomId, (msg) => {
      setMessages((prev) => {
        // Deduplicate by id
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    return unsub;
  }, [roomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = () => {
    const text = input.trim();
    if (!text || !roomId) return;
    sendMessage(roomId, userId, username || 'Guest', text);
    setInput('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const formatTime = (ts) => {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className={`chat-panel ${isOpen ? 'chat-panel--open' : ''}`}>
      <div className="chat-header">
        <span className="chat-header-title">💬 Chat</span>
        <button className="chat-close-btn" onClick={onClose}>✕</button>
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">No messages yet. Say hello! 👋</div>
        )}
        {messages.map((msg, i) => {
          const isMe = msg.from === userId;
          return (
            <div key={msg.id || i} className={`chat-msg ${isMe ? 'chat-msg--me' : ''}`}>
              <div className="chat-msg-header">
                <span className="chat-msg-user">{isMe ? 'You' : msg.username}</span>
                <span className="chat-msg-time">{formatTime(msg.timestamp)}</span>
              </div>
              <div className="chat-msg-text">{msg.text}</div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <div className="chat-input-row">
        <input
          className="chat-input"
          type="text"
          placeholder="Type a message..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          id="chat-input"
        />
        <button className="chat-send-btn" onClick={handleSend} disabled={!input.trim()} id="chat-send-btn">
          ➤
        </button>
      </div>
    </div>
  );
}

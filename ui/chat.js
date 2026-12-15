import { chatErrorText } from './agent.js';

/** @typedef {{ place: string, temp: number, desc: string, humidity?: number }} Weather */
/** @typedef {{ text: string, weather?: Weather, conversationId?: string }} Reply */

/** @param {{ fetch: typeof globalThis.fetch, storage: Record<string, string | undefined> }} deps */
export const createChatClient = ({ fetch, storage }) => {
  // Cada conversación nueva cambia de sesión: una respuesta que llega tarde no revive la anterior.
  let session = 0;

  const newConversation = () => {
    session++;
    delete storage.convId;
  };

  /** @param {{ text: string, kind: string, lang: string }} msg @returns {Promise<Reply>} */
  const send = async ({ text, kind, lang }) => {
    const mine = session;
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: storage.convId ?? null, message: text, kind, lang }),
      });
      const data = await res.json();
      if (!res.ok) return { text: chatErrorText(data.error?.code ?? '', data.error?.message ?? '', lang) };
      if (mine === session) storage.convId = data.conversationId;
      return data;
    } catch {
      return { text: chatErrorText('offline', '', lang) };
    }
  };

  /** @returns {Promise<{ role: string, content: string, weather?: Weather }[]>} */
  const restore = async () => {
    const id = storage.convId;
    if (!id) return [];
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}/messages`);
      if (res.status === 404) { delete storage.convId; return []; } // el servidor ya no la tiene
      return res.ok ? await res.json() : [];
    } catch {
      return [];
    }
  };

  return { send, newConversation, restore };
};

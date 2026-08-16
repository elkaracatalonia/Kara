// Persistence shim.
// Inside a Claude.ai artifact, window.storage provides a hosted key-value
// store. Outside that sandbox (this standalone Vite app), it falls back to
// the browser's localStorage so favorites and personal events still persist
// between visits on the same device.

const hasNativeStorage =
  typeof window !== "undefined" &&
  window.storage &&
  typeof window.storage.get === "function";

export const storage = {
  async get(key) {
    if (hasNativeStorage) return window.storage.get(key);
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? null : { key, value, shared: false };
    } catch {
      return null;
    }
  },

  async set(key, value) {
    if (hasNativeStorage) return window.storage.set(key, value);
    try {
      window.localStorage.setItem(key, value);
      return { key, value, shared: false };
    } catch {
      return null;
    }
  },

  async delete(key) {
    if (hasNativeStorage) return window.storage.delete(key);
    try {
      window.localStorage.removeItem(key);
      return { key, deleted: true, shared: false };
    } catch {
      return null;
    }
  },
};

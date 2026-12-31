// hooks/useLocalData.ts
import { useState, useEffect, useCallback } from 'react';

export function useLocalData<T extends { id: string }>(
  key: string,
  initialData: T[] = []
) {
  const [data, setData] = useState<T[]>(initialData);

  // Load from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(key);
    if (stored) {
      try {
        setData(JSON.parse(stored));
      } catch (e) {
        console.error(`Failed to parse ${key} from localStorage`, e);
      }
    }
  }, [key]);

  // Save to localStorage whenever data changes
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(data));
  }, [key, data]);

  const addItem = useCallback((item: Omit<T, 'id'>) => {
    // Omit<T, 'id'> plus a fresh id is a T; TypeScript cannot prove that for a generic T.
    const newItem = { ...item, id: crypto.randomUUID() } as T;
    setData(prev => [newItem, ...prev]);
  }, []);

  const updateItem = useCallback((id: string, updates: Partial<T>) => {
    setData(prev => prev.map(item => item.id === id ? { ...item, ...updates } : item));
  }, []);

  const deleteItem = useCallback((id: string) => {
    setData(prev => prev.filter(item => item.id !== id));
  }, []);

  return { data, setData, addItem, updateItem, deleteItem };
}
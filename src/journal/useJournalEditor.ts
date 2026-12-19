import { useState } from 'react';
import { createJournalEditor, type EditorState } from './journalEditor';

export function useJournalEditor<T extends EditorState>(initial: T) {
  const [state, setState] = useState(initial);
  const [editor] = useState(() => createJournalEditor(initial, setState));
  return [state, editor] as const;
}

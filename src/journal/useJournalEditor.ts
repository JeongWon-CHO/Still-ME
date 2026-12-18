import { useState } from 'react';
import { createJournalEditor, type EditorState } from './journalEditor';
import type { JournalDraft } from './draftStore';

export function useJournalEditor<T extends EditorState>(
  persist: (date: string, draft: JournalDraft, immediate?: boolean) => void,
  initial: T,
) {
  const [state, setState] = useState(initial);
  const [editor] = useState(() =>
    createJournalEditor(initial, persist, setState),
  );
  return [state, editor] as const;
}

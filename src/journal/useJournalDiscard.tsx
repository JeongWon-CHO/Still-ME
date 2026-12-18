import { useCallback, useState } from 'react';
import { Keyboard } from 'react-native';
import { Dialog } from '../Dialog';
import { Button } from '../ui';
import type { EntryWithPhotos } from '../store';
import {
  hasJournalChanges,
  isCurrentEdit,
  type EditorState,
} from './journalEditor';

type Request = { target: EditorState; editing: boolean; finish: () => void };

export function useJournalDiscard(read: () => EditorState) {
  const [pending, setPending] = useState<Request>();
  const request = useCallback(
    (original: EntryWithPhotos | null, finish: () => void) => {
      const target = read();
      if (!target.content || !hasJournalChanges(target.content, original)) {
        finish();
        return;
      }
      Keyboard.dismiss();
      setPending({
        target,
        editing: !!original || target.content.originalVersion !== null,
        finish,
      });
    },
    [read],
  );

  function resume() {
    setPending(undefined);
  }
  function confirm() {
    setPending(undefined);
    if (pending && isCurrentEdit(read(), pending.target)) pending.finish();
  }
  const dialog = pending && (
    <Dialog
      title={pending.editing ? '수정을 취소할까요?' : '작성을 취소할까요?'}
      message={
        pending.editing
          ? '변경한 내용과 사진은 저장되지 않아요.'
          : '작성한 내용과 사진이 사라져요.'
      }
      onClose={resume}
    >
      <Button
        label={pending.editing ? '계속 수정' : '계속 작성'}
        primary
        onPress={resume}
      />
      <Button
        label={pending.editing ? '수정 취소' : '작성 취소'}
        onPress={confirm}
      />
    </Dialog>
  );
  return { request, dialog };
}

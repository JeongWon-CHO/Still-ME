import { useRef, useState } from 'react';
import { Alert, Keyboard } from 'react-native';
import { Dialog } from '../Dialog';
import { Button } from '../ui';
import {
  discardJournalDraft,
  hasJournalChanges,
  type EditorState,
  type JournalOriginal,
} from './journalEditor';
import type { JournalDraft } from './draftStore';

const failure = '초안을 삭제하지 못했어요. 다시 시도해 주세요.';

type Request = { target: EditorState; editing: boolean; finish: () => void };

export function useJournalDiscard(
  read: () => EditorState,
  complete: (date: string, draft: JournalDraft) => Promise<void>,
) {
  const [pending, setPending] = useState<Request>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const deleting = useRef(false);

  async function discard({ target, finish }: Request) {
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    try {
      const unchanged = await discardJournalDraft(read, target, complete);
      setPending(undefined);
      if (unchanged) finish();
    } catch {
      if (pending) setFailed(true);
      else Alert.alert(failure);
    } finally {
      setBusy(false);
      deleting.current = false;
    }
  }

  function request(original: JournalOriginal | null, finish: () => void) {
    const target = read();
    if (!target.draft || deleting.current || pending) return;
    const action = {
      target,
      finish,
      editing: !!original || target.draft.originalVersion !== null,
    };
    if (!hasJournalChanges(target.draft, original)) {
      void discard(action);
      return;
    }
    setFailed(false);
    Keyboard.dismiss();
    setPending(action);
  }
  function resume() {
    if (!deleting.current) setPending(undefined);
  }
  const dialog = pending && (
    <Dialog
      title={pending.editing ? '수정을 취소할까요?' : '작성을 취소할까요?'}
      message={
        failed
          ? failure
          : pending.editing
            ? '변경한 내용과 사진은 저장되지 않아요.'
            : '작성한 내용과 사진이 사라져요.'
      }
      onClose={resume}
    >
      <Button
        label={pending.editing ? '계속 수정' : '계속 작성'}
        primary
        disabled={busy}
        onPress={resume}
      />
      <Button
        label={pending.editing ? '수정 취소' : '작성 취소'}
        disabled={busy}
        onPress={() => void discard(pending)}
      />
    </Dialog>
  );
  return { request, dialog, busy };
}
